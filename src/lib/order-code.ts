// El sistema de entregas manda el pedido como un token cifrado. Ese token queda guardado como
// `code` (clave única, evita duplicados); al cliente y al panel se les muestra el número propio
// y correlativo que la base asigna a cada pedido: PED-0001, PED-0002…
export function orderLabel(number: number): string {
  return `PED-${String(number).padStart(4, "0")}`;
}
