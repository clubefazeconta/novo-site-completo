-- Melhor Envio: serviço escolhido na cotação, prazo informado e a situação do pedido lá.
-- me_etiqueta_id guarda o id do pedido (order) no Melhor Envio.
ALTER TABLE envios ADD COLUMN me_servico_id INT;
ALTER TABLE envios ADD COLUMN me_prazo_dias INT;
ALTER TABLE envios ADD COLUMN me_status TEXT;
ALTER TABLE envios ADD COLUMN me_erro TEXT;
