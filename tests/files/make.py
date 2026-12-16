# Invented lists, saved by real Excel, Word and PDF writers.
import openpyxl, datetime as D, docx, random
from openpyxl.styles import Font
w=openpyxl.Workbook(); s=w.active; s.title='PSA and CGC'
s.append(['My grading 2026']); s.append([])
s.append(['Company','PSA']); s.append(['Submission reference','PSA-778812']); s.append(['Submission date',D.date(2026,3,12)]); s.append(['Service level','Value Plus']); s.append(['Status','Returned'])
s.append(['Card Name','Set','Card No.','Language','Grading Fee','Declared Value','Final Grade','Cert #','Card cost','Colour'])
s.append(['Charizard ex','151','199/165','English',25,300,10,88001,80,'red']); s.append(['Umbreon VMAX','Evolving Skies','215/203','English',25,600,9.5,88002,120.5,'black']); s.append(['Monkey D. Luffy','Awakening of the New Era','OP05-119','Japanese',25,100,9,88003,None,None])
s.append(['Shipping',20.01]); s.append(['Return shipping',14]); s.append(['Insurance',6]); s.append([])
s.append(['BGS Submission Spring']); s.append(['Submission date','01/04/2026']); s.append(['Status','Sent'])
s.append(['Pokemon','Number','Fee','Shipping','Declared']); s.append(['Gengar VMAX','271/264',30,5,200]); s.append(['Mew ex','205/165',30,7,90])
t=w.create_sheet('CGC'); t.append(['Submission','Company','Date Submitted','Card','Game','Number','Fee','Shipping','Grade'])
for r in [['C-1','CGC',D.datetime(2026,5,2),'Jinx','Riftbound','OGN-001/298',18,12,None],[None,None,None,'Ahri','Riftbound','OGN-002/298',18,None,None],['C-2','CGC',D.datetime(2026,5,9),'Nami','One Piece','OP01-016',18,9,None]]: t.append(r)
t.merge_cells('A2:A3')
w.save('/tmp/imp/grading.xlsx')
open('/tmp/imp/compras.csv','wb').write('Juego;Nombre;Expansión;Número;Idioma;Estado;Precio;Cantidad;Fecha;Vendedor;Pedido;Envío;Color\r\nPokémon;Charizard ex;151;199/165;Español;NM;1.250,50;1;03/02/2026;Peña;A-100;4,95;azul\r\nPokémon;Mew ex;151;205/165;Inglés;Casi nueva;12,00;2;03/02/2026;Peña;A-100;4,95;\r\nOne Piece;Nami;;OP01-016;Japonés;MP;$30;1;05/02/2026;Luis;A-101;;\r\nPokémon;Sin precio;;;;;;;06/02/2026;Luis;A-102;;\r\n'.encode('cp1252'))
d=docx.Document(); d.add_heading('Slabs',0); d.add_paragraph('One Piece:'); d.add_paragraph('Roronoa Zoro ST01-013 - English - PSA 10 - cert 5551 - €45',style='List Bullet'); d.add_paragraph('Pokémon:')
tb=d.add_table(rows=1,cols=6); [setattr(c,'text',x) for c,x in zip(tb.rows[0].cells,['Card','Number','Grader','Grade','Certificate','Paid'])]
for r in [['Blastoise','2/102','CGC','8.5','5552','210,00'],['Lugia','9/111','TCC Grading','9','5553','']]: [setattr(c,'text',x) for c,x in zip(tb.add_row().cells,r)]
d.add_paragraph('A sentence that is not a card, just a comment about the list'); d.save('/tmp/imp/slabs.docx')
p=docx.Document(); p.add_paragraph('Inventory list'); tb=p.add_table(rows=1,cols=6); [setattr(c,'text',x) for c,x in zip(tb.rows[0].cells,['Game','Name','Number','Language','Condition','Price'])]
for k in range(60): [setattr(c,'text',x) for c,x in zip(tb.add_row().cells,['Riftbound' if k%2 else 'One Piece',f'Test Hero {k+1}',f'OGN-{k+1:03d}/298' if k%2 else f'OP02-{k+1:03d}','English','' if k==4 else 'NM',f'{k+1},50'])]
p.save('/tmp/imp/list.docx')
with open('/tmp/imp/big.csv','w') as f:
    f.write('Game,Name,Set,Number,Language,Condition,Price,Market Value\n')
    for k in range(2000): f.write(f'Pokémon,Bulk Card {k},Bulk Set {k%20},{k%200+1}/200,English,NM,{k%50}.25,{k%70}.50\n')
