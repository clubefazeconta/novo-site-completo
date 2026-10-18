-- Número da jornada que o envio deve levar, para quando a box ainda não foi cadastrada ("Box a definir").
-- Quando a box com esse número for cadastrada, o envio passa a apontar para ela.
ALTER TABLE envios ADD COLUMN jornada_numero INT;
CREATE UNIQUE INDEX envios_cobranca_unica ON envios (cobranca_id) WHERE cobranca_id IS NOT NULL;
