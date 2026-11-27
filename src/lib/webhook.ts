// Normaliza o payload MESSAGES_UPSERT da Evolution API.
// O formato exato não foi confirmado na doc: o parser é tolerante e o
// servidor loga o corpo cru quando DEBUG_WEBHOOK=true.
export interface MensagemRecebida {
  chatId: string; // JID original da conversa (usar para responder)
  numero: string; // número canônico (usar para persistir)
  nome: string | undefined;
  texto: string;
  isGrupo: boolean;
  fromMe: boolean;
}

export function parseWebhook(body: any): MensagemRecebida | null {
  if (!body || String(body.event).toLowerCase().replace(/_/g, ".") !== "messages.upsert") {
    return null;
  }

  const data = Array.isArray(body.data) ? body.data[0] : body.data;
  const key = data?.key;
  if (!key?.remoteJid) return null;

  const texto: string | undefined =
    data.message?.conversation ?? data.message?.extendedTextMessage?.text;
  if (!texto) return null;

  const chatId: string = key.remoteJid;
  // Para contatos @lid, a Evolution (Baileys) pode trazer o número real em remoteJidAlt.
  const jidCanonico: string =
    chatId.endsWith("@lid") && key.remoteJidAlt ? key.remoteJidAlt : chatId;
  // Persistimos só os dígitos (ex: 558393804313) quando é um número de telefone.
  // Se continuar sendo um @lid sem número resolvido, guarda o JID inteiro.
  const numero: string = jidCanonico.endsWith("@s.whatsapp.net")
    ? jidCanonico.replace("@s.whatsapp.net", "")
    : jidCanonico;

  return {
    chatId,
    numero,
    nome: data.pushName ?? undefined,
    texto,
    isGrupo: chatId.endsWith("@g.us"),
    fromMe: Boolean(key.fromMe),
  };
}
