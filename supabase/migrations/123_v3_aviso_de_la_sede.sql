-- R24 · Modelo de la v3, parte 1: avisos y tableros (tasks/r24-…md; D116 [S]). Si la sede tiene aviso a la calle, el
-- ICA de la sede lleva una línea más (R40). Se edita en la sede (R27) y la sede nueva lo pregunta al abrirse.
alter table sedes add column tiene_aviso boolean not null default false;
