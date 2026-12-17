# Invented sample files for the migration test. Nothing here is real.
import openpyxl, zipfile, io, sys
from PIL import Image, ImageDraw
out = sys.argv[1]
wb = openpyxl.Workbook(); w = wb.active; w.title = 'Inventario'
for r in [['Juego','Nombre','Set','Número','Idioma','Estado','Empresa','Nota','Certificado','Precio compra','Fecha compra'],['Pokémon','Zorro Inventado','Set de Prueba','7/100','Español','NM','','','','12,50','03/02/2025'],['Pokémon','Zorro Inventado','Set de Prueba','7/100','Español','NM','','','','14','04/02/2025'],['One Piece','Pirata Inventado','OP-99','OP99-001','Inglés','NM','','','','',''],['Riftbound','Campeón Inventado','Prueba Uno','12','Inglés','LP','','','','5','05/02/2025'],['Pokémon','Dragón Inventado','Set de Prueba','99/100','Japonés','','PSA','10','55667788','80','06/02/2025']]: w.append(r)
def sheet(name, rows):
    s = wb.create_sheet(name)
    for r in rows: s.append(r)
sheet('Ventas', [['Fecha venta','Carta','Número','Precio venta','Comisión','Comprador','Plataforma','Pago','Pedido','Coste'],['10/03/2025','Zorro Inventado','7','25,50','1,20','Clienta Inventada','Vinted','Bizum','PED-0001',''],['11/03/2025','Lobo Inventado','3','30','','','Feria de prueba','Efectivo','PED-0002','10'],['12/03/2025','Tigre Inventado','4','15','','','','','PED-0003',''],['31/02/2025','Oso Inventado','5','9','','','','','','']])
sheet('Gastos', [['Fecha','Concepto','Importe','Categoría','Proveedor','Factura'],['01/04/2025','Sobres acolchados','12,30','Embalaje','Tienda Ficticia SL','FAC-9001'],['02/04/2025','Mesa en feria','40','Evento','','']])
sheet('Bulk', [['Categoría','Cantidad','Coste total'],['Comunes Inventadas',12500,250],['Energías Inventadas',3000,None]])
sheet('PCG', [['Unidades','Coste unitario','Moneda','Cambio'],[200,35,'CNY',0.125]])
wb.save(out + '/libro.xlsx')
open(out + '/clientes.json','w').write('[{"nombre":"Clienta Inventada","correo":"clienta@example.com","direccion":{"ciudad":"Soria"}},{"nombre":"Otra Persona Inventada","telefono":"600111222"}]')
open(out + '/proveedores.txt','w').write('Nombre\tTeléfono\nTienda Ficticia SL\t600333444\n')
def pic(text, c):
    i = Image.new('RGB', (900, 1260), c); ImageDraw.Draw(i).text((80, 600), text, fill='white'); b = io.BytesIO(); i.save(b, 'JPEG'); return b.getvalue()
z = zipfile.ZipFile(out + '/todo.zip', 'w', zipfile.ZIP_DEFLATED)
z.writestr('fotos/55667788.jpg', pic('front', (20, 60, 120))); z.writestr('fotos/55667788_back.jpg', pic('back', (120, 60, 20))); z.writestr('fotos/pirata inventado.jpg', pic('p', (20, 120, 60))); z.writestr('fotos/IMG_4411.jpg', pic('x', (90, 90, 90))); z.writestr('fotos/rota.jpg', b'no es una foto')
z.writestr('documentos/FAC-9001.pdf', open('tests/files/scan.pdf','rb').read()); z.writestr('facturas emitidas.csv', 'Tipo;Número;Fecha;Cliente;Base imponible;IVA;Total\nEmitida;2025-01;10/03/2025;Clienta Inventada;21,07;4,43;25,50\n'); z.writestr('raro.xyz', 'texto sin sentido'); z.close()
open(out + '/grande.csv','w').write('Fecha;Carta;Precio venta;Coste\n' + '\n'.join(f'{i%28+1:02d}/{i%9+1:02d}/2024;Carta Grande {i};{i%90+1},50;1' for i in range(5000)))
