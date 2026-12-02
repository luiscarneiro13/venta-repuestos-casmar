-- Normaliza el correlativo de facturas existentes puramente numéricas
-- a formato de 7 dígitos (ej. 0001 -> 0000001). No toca notas de entrega (NE-)
-- ni registros con letras (ej. T-A0001) y evita colisiones UNIQUE.
UPDATE ventas
SET numero_ticket = printf('%07d', CAST(numero_ticket AS INTEGER))
WHERE tipo_documento = 'factura'
  AND numero_ticket GLOB '[0-9]*'
  AND numero_ticket NOT GLOB '*[^0-9]*'
  AND length(numero_ticket) < 7
  AND NOT EXISTS (
    SELECT 1 FROM ventas v2
    WHERE v2.numero_ticket = printf('%07d', CAST(ventas.numero_ticket AS INTEGER))
  );
