# Investigación del 21/11/2026: World Office, el contador y el modelo

Resumen de dos investigaciones web y una consulta a la documentación de Anthropic. «No confirmado» significa que no hay fuente pública que lo diga.

## 1. Lo que World Office Cloud ya hace

### Punto de venta
- Producto propio: **World Office POS** (plan Cloud POS; incluido en Pyme Plus y Enterprise). Turnos, apertura y cierre de caja, inventario por punto de venta y bodega, modo sin conexión, factura electrónica desde el POS.
- Contabiliza las ventas y descuenta inventario solo, sin integración.
- Módulo **Gastrobar** (adicional): mesas, pedidos, comandas, recetas. Sin página pública ni precio.
- Sucursales por plan: Cloud POS 2, Pyme Plus 3, Enterprise 5. Una empresa (NIT) por licencia Cloud.
- No confirmado: documento equivalente POS electrónico en Cloud, ventas por centro de costo por sede, integración con POS de terceros (solo Toteat dice tenerla, sin detalle).
- Fuentes: https://www.worldoffice.com.co/pos/ · https://www.worldoffice.com.co/planes-cloud.html

### Facturas de compra (solo Enterprise)
- **Causación automática de documentos DIAN**: descarga las compras directo de la DIAN (no de un correo), crea el proveedor si no existe, y deja la compra contabilizada por plantilla. Sin revisión previa: «el modelo es la parametrización».
- No es desatendida: cada sincronización pide un token que llega al correo del representante legal.
- Lo que no pasa las validaciones queda pendiente («Error al crear», «Reprocesar documentos»).
- Eventos RADIAN automáticos: acuse (030), recibo del bien (032), aceptación expresa (033), por empresa o sucursal. En Pyme Plus son manuales.
- Emite documento soporte electrónico.
- No confirmado: cómo asigna sede, bodega o centro de costo a una compra descargada cuando hay varias sedes con un NIT; si existe buzón de correo de recepción.
- Fuentes: https://worldoffice.com.co/inteligencia-artificial/causacion-automatica-dian/ · https://worldoffice.com.co/inteligencia-artificial/acuse-automatico-dian/

### API
- Solo Enterprise, con tope de **100 documentos procesados al mes** (no dice qué cuenta ni si se amplía).
- La especificación completa está abierta: https://api.worldoffice.cloud/swagger (101 operaciones). El proyecto la daba por no leída.
- Token JWT con prefijo `WO`, por cuenta de servicio. Sin OAuth, sin webhooks, sin ambiente de pruebas documentado.
- Sí hay comprobante contable genérico: `POST /contabilidad/crearDocContable` (tipos RC, NC, CE, CV, NO, DP) con `asientos[]`.
- Compras: crear, editar, contabilizar, anular (FC, NCC, NDC, OC…), con `numeroExterno` y `prefijoExterno`.
- Ventas, terceros, productos, existencias por bodega, plan de cuentas, centros de costo.
- No hay endpoint de búsqueda por prefijo y número (se filtra en los listados; por probar). No hay API de nómina.
- Conector MCP propio para Claude y ChatGPT: solo lectura, 12 informes.
- Fuentes: https://developer.worldoffice.cloud/ · https://worldoffice.com.co/inteligencia-artificial/asistente-ia-claude-chatgpt/

### Otros
- Conciliación bancaria con IA (Enterprise): importa extracto CSV, TXT, Excel o PDF; propone cruces; causa 4x1000 y comisiones. Sin conexión con bancos.
- Nómina y nómina electrónica (Enterprise), inventarios por sucursal y bodega, exógena.
- Fuente: https://worldoffice.com.co/inteligencia-artificial/conciliacion-bancaria-ia/

## 2. Cómo trabaja un contador colombiano

- Cierre mensual (checklist de Actualícese): conciliar PILA, bancos, facturación electrónica contra la DIAN, impuestos y retenciones, activos fijos, cuentas por pagar y cobrar, nómina electrónica, obligaciones financieras, balance de prueba, provisiones, bloqueo del periodo. https://actualicese.com/conferencia-checklist-para-que-el-proceso-del-cierre-mensual-sea-un-exito/
- La factura de compra llega al correo de recepción de la empresa registrado ante la DIAN (ZIP con XML), no a la sede. https://micrositios.dian.gov.co/sistema-de-facturacion-electronica/?p=151
- Compras a crédito: acuse de recibo y recibo del bien son obligatorios para que el costo y el IVA sean deducibles (Resolución DIAN 85 de 2022, art. 34). De contado no se exigen. https://www.gerencie.com/acuse-de-recibo-de-la-factura-electronica.html
- Documento soporte para compras a no obligados a facturar, el mismo día o acumulado semanal. https://incp.org.co/agendatributariaincp/noticias/2025/06/generar-el-documento-soporte-con-no-obligados-a-facturar-fuera-de-los-plazos-establecidos-invalida-su-efecto-fiscal/
- Ventas: salen del POS. Documento equivalente electrónico POS obligatorio desde 2024. Impuesto al consumo del 8 % en restaurantes, bimestral. Propinas como pasivo para terceros. https://www.gerencie.com/responsables-del-impuesto-al-consumo-de-restaurantes.html
- Varias sedes: cierre de caja diario por local, centro de costo por local, traslados entre locales al costo. https://blog.alegra.com/colombia/contabilidad-para-negocios-retail-en-colombia/
- Roles: el auxiliar registra; el contador (a menudo externo) supervisa, concilia, cierra y declara.

### Frente al flujo de la plataforma
- Coincide: causar con cuenta y centro de costo por sede, conciliación bancaria, cierre con lista por sede, inventarios.
- Falta: ventas del POS y cierre de caja, eventos RADIAN, documento soporte, PILA y nómina electrónica, ajustes de cierre, declaraciones, caja menor, traslados entre sedes.
- No corresponde: que cada sede suba el XML; que el contador apruebe cada documento (eso es del auxiliar); «planeación de compras» como módulo contable; impuestos cerrados por sede (solo el ICA es territorial).

## 3. El modelo con la cuenta del cliente
- Llave de API propia del cliente: permitido y sencillo.
- Entrar con la suscripción (Claude Pro o Max): Anthropic no lo permite a aplicaciones de terceros. https://code.claude.com/docs/en/legal-and-compliance
- MCP sirve al revés: la plataforma se expone como conector y el Claude o ChatGPT del cliente se conecta a ella.

## 4. Migración de escritorio a Cloud (R23, 26/11/2026)

Esta sección no se copió de la investigación del 21/11: se reinvestigó en R23, con fuentes y fecha de consulta.
- Qué exporta el escritorio y qué importa Cloud, tipo de documento por tipo de documento, con el rótulo de cada campo: `docs/migracion/formatos-world-office.md`.
- El plan: qué migra World Office, qué no, cómo lo cubrimos, los cuadres, el cronograma y quién da el visto bueno: `docs/migracion/plan.md`.
