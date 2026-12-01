-- Agrega número de control (forma libre SENIAT, ej. 00-000001) y trazabilidad
-- de factura reemplazada (cuando una hoja preimpresa se daña y se reemite).
ALTER TABLE ventas ADD COLUMN numero_control TEXT;
ALTER TABLE ventas ADD COLUMN reemplaza_venta_id INTEGER REFERENCES ventas(id);
