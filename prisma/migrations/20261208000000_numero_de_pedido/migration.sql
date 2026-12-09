-- Número corto y correlativo por pedido; los existentes se numeran por orden de creación
CREATE SEQUENCE "Order_number_seq";
ALTER TABLE "Order" ADD COLUMN "number" INTEGER;
UPDATE "Order" o SET "number" = n.rn FROM (SELECT id, ROW_NUMBER() OVER (ORDER BY "createdAt", id) AS rn FROM "Order") n WHERE o.id = n.id;
SELECT setval('"Order_number_seq"', COALESCE((SELECT MAX("number") FROM "Order"), 0) + 1, false);
ALTER TABLE "Order" ALTER COLUMN "number" SET DEFAULT nextval('"Order_number_seq"');
ALTER TABLE "Order" ALTER COLUMN "number" SET NOT NULL;
ALTER SEQUENCE "Order_number_seq" OWNED BY "Order"."number";
CREATE UNIQUE INDEX "Order_number_key" ON "Order"("number");
