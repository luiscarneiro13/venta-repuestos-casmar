-- Quita el prefijo 'T-' de facturas existentes con formato T-0001 (solo dígitos tras T-).
-- No toca seeds históricos (T-A####, T-B####) ni notas de entrega (NE-####),
-- y evita colisiones con correlativos que ya existan sin prefijo.
UPDATE ventas
SET numero_ticket = substr(numero_ticket, 3)
WHERE tipo_documento = 'factura'
  AND numero_ticket GLOB 'T-[0-9]*'
  AND substr(numero_ticket, 3) NOT GLOB '*[^0-9]*'
  AND NOT EXISTS (
    SELECT 1 FROM ventas v2
    WHERE v2.numero_ticket = substr(ventas.numero_ticket, 3)
  );
