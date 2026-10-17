-- Os textos padrão dos e-mails foram gravados com "\n" literal. Troca por quebra de linha de verdade.
UPDATE templates_email SET corpo = replace(corpo, '\n', E'\n') WHERE corpo LIKE '%\n%';
