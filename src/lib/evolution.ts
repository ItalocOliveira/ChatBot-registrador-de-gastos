// Cliente HTTP mínimo da Evolution API (v2).
export interface Mensageiro {
  enviarTexto(chatId: string, texto: string): Promise<void>;
}

export class EvolutionClient implements Mensageiro {
  constructor(
    private readonly baseUrl = process.env.EVOLUTION_API_URL!,
    private readonly apiKey = process.env.EVOLUTION_API_KEY!,
    private readonly instance = process.env.EVOLUTION_INSTANCE!,
  ) {}

  async enviarTexto(chatId: string, texto: string): Promise<void> {
    // A doc descreve `textMessage.text`; as versões v2 costumam aceitar `text`.
    // Mandamos os dois até confirmar contra a instância real.
    const res = await fetch(
      `${this.baseUrl}/message/sendText/${this.instance}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json", apikey: this.apiKey },
        body: JSON.stringify({
          number: chatId,
          text: texto,
          textMessage: { text: texto },
        }),
      },
    );
    if (!res.ok) {
      throw new Error(
        `Evolution sendText falhou: ${res.status} ${await res.text()}`,
      );
    }
  }
}
