import type {Recipient} from './models'

export async function downloadRecipients(rows:Recipient[]){
  const {default:ExcelJS}=await import('exceljs')
  const workbook=new ExcelJS.Workbook()
  const sheet=workbook.addWorksheet('Invitaciones')
  sheet.columns=[
    {header:'Invitado',key:'name',width:34},{header:'Teléfono',key:'phone',width:22},
    {header:'Cupo',key:'party',width:12},{header:'Mensaje',key:'delivery',width:22},
    {header:'Respuesta',key:'rsvp',width:20},{header:'Abrió enlace',key:'opened',width:18},
  ]
  sheet.getRow(1).font={bold:true,color:{argb:'FFFFFFFF'}}
  sheet.getRow(1).fill={type:'pattern',pattern:'solid',fgColor:{argb:'FF244C40'}}
  sheet.autoFilter='A1:F1'
  for(const row of rows)sheet.addRow({
    name:row.full_name,phone:row.phone ?? '',party:row.party_size,
    delivery:row.sent_at?'Enviado':'Sin enviar',
    rsvp:row.rsvp_status==='yes'?'Confirmó':row.rsvp_status==='no'?'No asistirá':'Sin respuesta',
    opened:row.open_count>0?'Sí':'No',
  })
  const bytes=await workbook.xlsx.writeBuffer()
  const url=URL.createObjectURL(new Blob([new Uint8Array(bytes)],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'}))
  const link=document.createElement('a');link.href=url;link.download='jotopa-invitaciones-filtradas.xlsx';link.click()
  window.setTimeout(()=>URL.revokeObjectURL(url),60000)
}
