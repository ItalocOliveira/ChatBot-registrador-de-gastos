import { extrairGasto } from "../services/extracaoGasto.service";
import { GastosService } from "../services/gastos.service";
import { UsuariosService } from "../services/usuarios.service";
import { MensagensService } from "../services/mensagens.service";
import { SugestoesService } from "../services/sugestoes.service";
import { sortearResposta } from "../config/respostas";
import { Mensageiro } from "../lib/evolution";
import { MensagemRecebida } from "../lib/webhook";

export interface MensagemHandlerDeps {
  gastosService: GastosService;
  usuariosService: UsuariosService;
  mensagensService: MensagensService;
  sugestoesService: SugestoesService;
}

export async function handleMessage(
  mensageiro: Mensageiro,
  msg: MensagemRecebida,
  {
    gastosService,
    usuariosService,
    mensagensService,
    sugestoesService,
  }: MensagemHandlerDeps,
): Promise<void> {
  if (msg.isGrupo || msg.fromMe || !msg.texto) return;

  const { chatId, numero: numeroCanonico, nome: nomeUsuario, texto } = msg;

  console.log("--- Nova Mensagem Recebida ---");
  console.log("De:", chatId, "| canônico:", numeroCanonico);
  console.log("Nome:", nomeUsuario);
  console.log("Conteúdo da mensagem:", texto);
  console.log("--------------------------------\n");

  try {
    const usuario = await usuariosService.findOrCreate({
      numero: numeroCanonico,
      nome: nomeUsuario,
    });

    const resultado = await extrairGasto(texto);

    // Estoque de mensagens: best-effort, não derruba o fluxo.
    mensagensService
      .create({
        numero: numeroCanonico,
        nome: nomeUsuario,
        texto,
        tipo: resultado.tipo,
      })
      .catch((error) =>
        console.error("Falha ao registrar mensagem no estoque:", error),
      );

    if (resultado.tipo === "gasto") {
      if (
        resultado.valor === null ||
        resultado.categoria === null ||
        resultado.descricao === null
      ) {
        throw new Error(
          "Resultado do tipo 'gasto' veio sem valor/categoria/descricao.",
        );
      }

      await gastosService.create({
        valor: String(resultado.valor),
        categoria: resultado.categoria,
        descricao: resultado.descricao,
        usuarioId: usuario.id,
      });
    }

    if (resultado.tipo === "sugestao") {
      if (!texto.trim().toLowerCase().startsWith("/sugestao")) {
        await mensageiro.enviarTexto(chatId, sortearResposta("outro"));
        return;
      }

      if (!resultado.descricao) {
        await mensageiro.enviarTexto(
          chatId,
          "Faltou escrever a sugestão junto, tipo: /sugestao sua ideia aqui",
        );
        return;
      }

      await sugestoesService.create({
        numero: numeroCanonico,
        nome: nomeUsuario,
        texto: resultado.descricao,
      });

      await mensageiro.enviarTexto(chatId, sortearResposta("sugestao"));
      return;
    }

    if (resultado.tipo === "resumo") {
      await mensageiro.enviarTexto(chatId, sortearResposta(resultado.tipo));

      const gastosDoMes = await gastosService.getGastosDoMes(usuario.id);
      const total = gastosDoMes.reduce(
        (soma, gasto) => soma + Number(gasto.valor),
        0,
      );

      await mensageiro.enviarTexto(
        chatId,
        `Total gasto esse mês: R$ ${total.toFixed(2)} \n(${gastosDoMes.length} gastos registrados).`,
      );
      return;
    }

    await mensageiro.enviarTexto(chatId, sortearResposta(resultado.tipo));
  } catch (error) {
    console.error("Erro ao processar mensagem:", error);
    await mensageiro
      .enviarTexto(
        chatId,
        "Perai, deu pau aqui. Tenta mandar a mensagem dnv pfv.",
      )
      .catch((e) => console.error("Falha ao enviar mensagem de erro:", e));
  }
}
