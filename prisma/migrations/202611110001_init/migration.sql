CREATE TABLE "Nota" ("id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT, "titulo" TEXT NOT NULL, "contenido" TEXT NOT NULL);
CREATE TABLE "Conversacion" ("id" TEXT NOT NULL PRIMARY KEY, "sesion" TEXT NOT NULL, "titulo" TEXT NOT NULL DEFAULT 'Nueva conversación', "creada" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP, "actualizada" DATETIME NOT NULL);
CREATE TABLE "Mensaje" ("id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT, "conversacionId" TEXT NOT NULL, "role" TEXT NOT NULL, "content" TEXT NOT NULL, "creado" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP, CONSTRAINT "Mensaje_conversacionId_fkey" FOREIGN KEY ("conversacionId") REFERENCES "Conversacion" ("id") ON DELETE CASCADE ON UPDATE CASCADE);
CREATE TABLE "UsoIA" ("id" TEXT NOT NULL PRIMARY KEY, "sesion" TEXT NOT NULL, "creado" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP, "modelo" TEXT NOT NULL, "operacion" TEXT NOT NULL, "estado" TEXT NOT NULL, "entrada" INTEGER, "salida" INTEGER, "cache" INTEGER, "costoUSD" REAL, "tarifaEntrada" REAL NOT NULL, "tarifaSalida" REAL NOT NULL, "tarifaCache" REAL NOT NULL);
CREATE INDEX "Conversacion_sesion_actualizada_idx" ON "Conversacion"("sesion", "actualizada");
CREATE INDEX "Mensaje_conversacionId_id_idx" ON "Mensaje"("conversacionId", "id");
CREATE INDEX "UsoIA_sesion_creado_idx" ON "UsoIA"("sesion", "creado");
