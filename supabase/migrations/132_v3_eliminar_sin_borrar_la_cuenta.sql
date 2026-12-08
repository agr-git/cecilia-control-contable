-- R27 · Eliminar a una persona, segunda parte (D114 [S], D139). La 130 quitó la llave `perfiles.id → auth.users`
-- para que la fila sobreviviera a la cuenta borrada. El recorrido mostró el costo: lo que se limpia borrando solo la
-- cuenta de Auth (pruebas, soporte) dejaba perfiles huérfanos que salían en el inicio de la dueña. Se elige la otra
-- salida que dejó R24: la cuenta no se borra; se bloquea y se le cambia el correo a uno que no existe
-- (lib/personas.ts, completarEliminaciones). No puede entrar, el correo queda libre para invitarla otra vez, y la fila
-- de la persona, con su nombre para la bitácora, se queda. La llave vuelve, en cascada, como antes de la 130.
-- `not valid`: no revisa las filas que ya están (los huérfanos de pruebas de hoy los borra la próxima siembra), pero sí
-- rige para lo nuevo y borra en cascada.
alter table perfiles
  add constraint perfiles_id_fkey foreign key (id) references auth.users (id) on delete cascade not valid;
