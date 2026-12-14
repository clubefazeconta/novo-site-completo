-- O código do lote cortava em 2 dígitos (lpad corta): depois do L99 viria "L10" de novo e o lote não era criado.
CREATE OR REPLACE FUNCTION proximo_codigo_lote() RETURNS text LANGUAGE plpgsql AS $$
DECLARE n text := nextval('seq_lote')::text;
BEGIN
  RETURN 'L' || CASE WHEN length(n) < 2 THEN lpad(n, 2, '0') ELSE n END;
END $$;
ALTER TABLE lotes ALTER COLUMN codigo SET DEFAULT proximo_codigo_lote();
