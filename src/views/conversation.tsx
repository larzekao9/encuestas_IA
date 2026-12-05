import type { Message } from "@/generated/prisma/client";
import { formatDate } from "./labels";

const AUTHOR = { BOT: "PROANI", AI: "PROANI (asistente IA)", CUSTOMER: "Cliente", HUMAN: "Equipo" } as const;

export function Conversation({ messages }: { messages: Message[] }) {
  return (
    <ul className="space-y-2">
      {messages.map((m) => (
        <li key={m.id} className={`max-w-[85%] rounded-lg px-3 py-2 text-sm ${m.direction === "INBOUND" ? "ml-auto bg-emerald-100" : "bg-white shadow-sm"}`}>
          <div className="text-xs text-stone-500">{AUTHOR[m.author]} · {formatDate(m.createdAt)}</div>
          <p className="whitespace-pre-wrap">{m.body}</p>
        </li>
      ))}
    </ul>
  );
}
