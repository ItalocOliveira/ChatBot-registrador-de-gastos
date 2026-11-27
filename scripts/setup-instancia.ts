// Cria a instância na Evolution API com o webhook apontando pro bot.
// Uso: npx ts-node scripts/setup-instancia.ts
// Depois abra o QR: GET <EVOLUTION_API_URL>/instance/connect/<instancia> (header apikey).
import "../src/env";

const base = process.env.EVOLUTION_API_URL!;
const apikey = process.env.EVOLUTION_API_KEY!;
const instanceName = process.env.EVOLUTION_INSTANCE!;

async function main() {
  const res = await fetch(`${base}/instance/create`, {
    method: "POST",
    headers: { "Content-Type": "application/json", apikey },
    body: JSON.stringify({
      instanceName,
      qrcode: true,
      integration: "WHATSAPP-BAILEYS",
      webhook: {
        enabled: true,
        url: process.env.WEBHOOK_URL,
        events: ["MESSAGES_UPSERT", "CONNECTION_UPDATE"],
      },
    }),
  });
  console.log(res.status, await res.text());
}
main();
