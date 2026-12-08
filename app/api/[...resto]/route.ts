// #39: sin esta ruta, una /api/<algo que no existe> la tomaría app/(privado)/[...ruta] y respondería una página con
// el marco. Una API que no existe responde 404, sin cuerpo.
const noExiste = (): Response => new Response(null, { status: 404 });

export { noExiste as GET, noExiste as POST, noExiste as PUT, noExiste as PATCH, noExiste as DELETE };
