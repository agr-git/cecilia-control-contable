-- R22: se va «Usuarios de prueba» del ingreso (D112 [S]): en pruebas también se entra con correo y contraseña. La
-- lista de personas que la pantalla pintaba sin sesión (20, 102, 109) ya no tiene quién la lea, y no queda ni oculta:
-- sin sesión ya no se lee nada.
drop function if exists public.usuarios_del_demo();
