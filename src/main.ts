import "./env";
import http from "node:http";
import { GastosService } from "./services/gastos.service";
import { GastosRepository } from "./repositories/gastos.repositories";
import { UsuariosService } from "./services/usuarios.service";
import { UsuariosRepository } from "./repositories/usuarios.repositories";
import { MensagensService } from "./services/mensagens.service";
import { MensagensRepository } from "./repositories/mensagens.repositories";
import { SugestoesService } from "./services/sugestoes.service";
import { SugestoesRepository } from "./repositories/sugestoes.repositories";
import { handleMessage } from "./handlers/mensagem.handler";
import { EvolutionClient } from "./lib/evolution";
import { parseWebhook } from "./lib/webhook";

const deps = {
  gastosService: new GastosService(new GastosRepository()),
  usuariosService: new UsuariosService(new UsuariosRepository()),
  mensagensService: new MensagensService(new MensagensRepository()),
  sugestoesService: new SugestoesService(new SugestoesRepository()),
};
const evolution = new EvolutionClient();
const debug = process.env.DEBUG_WEBHOOK === "true";

const server = http.createServer((req, res) => {
  if (req.method === "GET" && req.url === "/health") {
    res.writeHead(200).end("ok");
    return;
  }

  // Aceita /webhook e /webhook/<evento> (caso webhook_by_events esteja ligado).
  if (req.method !== "POST" || !req.url?.startsWith("/webhook")) {
    res.writeHead(404).end();
    return;
  }

  let raw = "";
  req.on("data", (chunk) => (raw += chunk));
  req.on("end", () => {
    // Responde já: IA + banco podem demorar e a Evolution não precisa esperar.
    res.writeHead(200).end("ok");

    try {
      const body = JSON.parse(raw);
      if (debug) console.log("[webhook]", JSON.stringify(body));
      const msg = parseWebhook(body);
      if (!msg) return;
      handleMessage(evolution, msg, deps).catch((e) =>
        console.error("Erro no handler:", e),
      );
    } catch (e) {
      console.error("Webhook inválido:", e);
    }
  });
});

const port = Number(process.env.PORT || 3000);
server.listen(port, () => console.log(`Bot ouvindo webhooks na porta ${port}`));
