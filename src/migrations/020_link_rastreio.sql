-- Pedido despachado: o código fica em {rastreio} e o link do rastreio em {link_rastreio} (vira o botão "Rastrear pedido").
-- Só muda o texto de fábrica; quem já editou o e-mail mantém o seu (e pode incluir {link_rastreio}).
UPDATE templates_email SET corpo = E'Oi, {nome}! Sua box está a caminho. Rastreio: {rastreio}\n{link_rastreio}'
WHERE chave = 'pedido_despachado' AND corpo = 'Oi, {nome}! Sua box está a caminho. Rastreio: {rastreio}';
