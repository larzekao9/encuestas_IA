import { describe, expect, it } from "vitest";
import { parseProductsCsv } from "@/services/product-import.service";

describe("parseProductsCsv", () => {
  it("lee comas, tildes en la cabecera y BOM", () => {
    const rows = parseProductsCsv("﻿Nombre,Categoría,Especie,Descripción\nSUPER POLLO,Avícola,,\n");
    expect(rows).toEqual([{ nombre: "SUPER POLLO", categoria: "Avícola" }]);
  });

  it("acepta punto y coma", () => {
    const rows = parseProductsCsv('nombre;categoria;descripcion\nOviphos;Ovinos;"Uno, dos"');
    expect(rows[0]?.descripcion).toBe("Uno, dos");
  });

  it("informa la línea de cada error", () => {
    expect(() => parseProductsCsv("nombre,categoria\n,Avícola\nA,Ovinos\na,Ovinos")).toThrow(
      expect.objectContaining({
        details: ["Línea 2: el nombre es obligatorio", 'Línea 4: producto repetido "a"'],
      }),
    );
  });

  it("rechaza columnas faltantes y archivos sin datos", () => {
    expect(() => parseProductsCsv("nombre\nA")).toThrow("Faltan columnas: categoria");
    expect(() => parseProductsCsv("nombre,categoria\n")).toThrow("no tiene productos");
  });
});
