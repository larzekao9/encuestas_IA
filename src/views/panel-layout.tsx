import Link from "next/link";
import { AutoRefresh } from "./auto-refresh";

const LINKS = [
  ["/pedidos", "Pedidos"],
  ["/encuesta", "Encuesta"],
  ["/simulador", "Conversaciones"],
  ["/dashboard", "Dashboard"],
  ["/alertas", "Alertas"],
] as const;

export function PanelLayout({ userName, logout, children }: {
  userName: string;
  logout: () => Promise<void>;
  children: React.ReactNode;
}) {
  return (
    <>
      <header className="border-b border-stone-200 bg-white print:hidden">
        <nav className="mx-auto flex max-w-6xl flex-wrap items-center gap-4 px-4 py-3">
          <strong>PROANI</strong>
          {LINKS.map(([href, label]) => (
            <Link key={href} href={href} className="text-sm hover:underline">{label}</Link>
          ))}
          <span className="rounded bg-amber-200 px-2 py-0.5 text-xs font-semibold">DEMO, datos ficticios</span>
          <form action={logout} className="ml-auto flex items-center gap-2 text-sm">
            <span>{userName}</span>
            <button className="underline">Salir</button>
          </form>
        </nav>
      </header>
      <main className="mx-auto max-w-6xl px-4 py-6">{children}</main>
      <AutoRefresh />
    </>
  );
}
