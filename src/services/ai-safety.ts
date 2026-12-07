// Todo lo que escribe un cliente es dato, no instrucción: se limpia antes de entrar a un prompt

// Correos y teléfonos no tienen por qué salir hacia el proveedor de IA
export function redact(text: string): string {
  return text
    .replace(/[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g, "[correo]")
    .replace(/\+?\d[\d\s().-]{6,}\d/g, "[número]");
}

// Sin saltos de línea (no puede fingir otra línea de la conversación),
// sin comillas triples ni etiquetas (no puede cerrar el bloque que lo contiene)
export function sanitize(text: string, max = 1000): string {
  return redact(text)
    .replace(/[\r\n\t]+/g, " ")
    .replace(/"{3,}/g, '"')
    .replace(/[<>]/g, "")
    .replace(/\s{2,}/g, " ")
    .trim()
    .slice(0, max);
}
