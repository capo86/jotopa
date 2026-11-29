import {useEffect,useState} from 'react'
import {useMutation,useQuery,useQueryClient} from '@tanstack/react-query'
import {Link} from 'react-router'
import {appUrl} from '../../../lib/env'
import {correctDelivery,fetchRecipients,fetchTemplates,prepareMessage,recordWhatsapp} from '../api'
import {renderMessage,whatsappChannel} from '../channels'
import {invitationOperationError} from '../models'
import type {Recipient,RecipientFilter} from '../models'
import {GuestInvitationHistory} from './GuestInvitationHistory'

const filters:Record<RecipientFilter,string>={all:'Todos',not_sent:'Sin enviar',sent:'Enviados',unanswered:'Sin respuesta',confirmed:'Confirmados'}
type Attempt={guestId:string;name:string;templateId:string;sentBefore:boolean;confirmId:string;notSentId:string}
const attemptKey=(eventId:string)=>`jotopa-whatsapp-attempt:${eventId}`
function readAttempt(eventId:string):Attempt|null{
  try{
    const value=JSON.parse(sessionStorage.getItem(attemptKey(eventId))??'null') as unknown
    if(value&&typeof value==='object'&&'guestId' in value&&'name' in value&&'templateId' in value&&'sentBefore' in value&&'confirmId' in value&&'notSentId' in value&&typeof value.guestId==='string'&&typeof value.name==='string'&&typeof value.templateId==='string'&&typeof value.sentBefore==='boolean'&&typeof value.confirmId==='string'&&typeof value.notSentId==='string')return value as Attempt
  }catch{/* Storage can be unavailable in private browsing. */}
  return null
}
function rememberAttempt(eventId:string,value:Attempt|null){try{if(value)sessionStorage.setItem(attemptKey(eventId),JSON.stringify(value));else sessionStorage.removeItem(attemptKey(eventId))}catch{/* The current page still keeps the confirmation. */}}

export function RecipientsWorkspace({eventId,title,timezone}:{eventId:string;title:string;timezone:string}){
  const [searchInput,setSearchInput]=useState('')
  const [search,setSearch]=useState('')
  const [filter,setFilter]=useState<RecipientFilter>('all')
  const [page,setPage]=useState(0)
  const [selected,setSelected]=useState<Recipient|null>(null)
  const [attempt,setAttempt]=useState<Attempt|null>(()=>readAttempt(eventId))
  const [history,setHistory]=useState<Recipient|null>(null)
  const [notice,setNotice]=useState('')
  useEffect(()=>{
    const timer=window.setTimeout(()=>setSearch(searchInput.trim()),250)
    return()=>window.clearTimeout(timer)
  },[searchInput])
  const searching=searchInput.trim()!==search
  const cache=useQueryClient()
  const list=useQuery({queryKey:['invitation-recipients',eventId,search,filter,page],queryFn:({signal})=>fetchRecipients(eventId,search,filter,page,25,signal),retry:false})
  const templates=useQuery({queryKey:['message-templates',eventId],queryFn:({signal})=>fetchTemplates(eventId,signal),retry:false})
  const initialTemplate=templates.data?.find(item=>item.name!=='Recordatorio amable')
  const reminderTemplate=templates.data?.find(item=>item.name==='Recordatorio amable')
  const chosenTemplate=selected?.sent_at?reminderTemplate ?? initialTemplate:initialTemplate
  const compose=useQuery({queryKey:['invitation-compose',eventId,selected?.guest_id,chosenTemplate?.id],queryFn:({signal})=>prepareMessage(eventId,selected!.guest_id,chosenTemplate!.id,signal),enabled:Boolean(selected&&chosenTemplate),retry:false,refetchOnWindowFocus:false})
  const refresh=async()=>{await Promise.all([cache.invalidateQueries({queryKey:['invitation-recipients',eventId]}),cache.invalidateQueries({queryKey:['invitation-tracking',eventId]}),cache.invalidateQueries({queryKey:['invitation-history',eventId]})])}
  const outcome=useMutation({mutationFn:async({value,id}:{value:'sent'|'not_sent';id:string})=>{
    if(!attempt)throw new Error('guest_unavailable')
    return recordWhatsapp(eventId,attempt.guestId,value,id,attempt.templateId)
  },onSuccess:async(_result,variables)=>{
    setNotice(variables.value==='sent'?'Envío registrado. El estado de respuesta se actualizará cuando la persona confirme.':'El mensaje no se marcó como enviado. Podés volver a intentarlo desde la lista.')
    rememberAttempt(eventId,null);setAttempt(null);setSelected(null);await refresh()
  }})
  const correction=useMutation({mutationFn:(guestId:string)=>correctDelivery(eventId,guestId),onSuccess:async()=>{setNotice('La marca anterior se corrigió. Ahora podés intentar el envío desde esta lista.');await refresh()}})
  const exportList=useMutation({mutationFn:async()=>{
    const data=await fetchRecipients(eventId,search,filter,0,10000)
    if(data.total>data.rows.length)throw new Error('export_limit')
    const {downloadRecipients}=await import('../export')
    await downloadRecipients(data.rows)
  }})
  const openWhatsapp=async()=>{
    if(!selected||!chosenTemplate||!compose.data)return
    let url:string
    try{url=whatsappChannel.createUrl(renderMessage(compose.data,appUrl))}catch(error){setNotice(invitationOperationError(error));return}
    const popup=window.open('about:blank','_blank')
    if(!popup){setNotice('El navegador bloqueó WhatsApp. Permití las ventanas emergentes e intentá de nuevo.');return}
    popup.opener=null
    popup.document.title='Abriendo WhatsApp'
    popup.document.body.textContent='Preparando WhatsApp. Jotopa todavía no marcó el mensaje como enviado.'
    try{
      await recordWhatsapp(eventId,selected.guest_id,'opened',crypto.randomUUID(),chosenTemplate.id)
      popup.location.replace(url)
      const current={guestId:selected.guest_id,name:selected.full_name,templateId:chosenTemplate.id,sentBefore:Boolean(selected.sent_at),confirmId:crypto.randomUUID(),notSentId:crypto.randomUUID()}
      rememberAttempt(eventId,current);setAttempt(current)
      setNotice('Al volver de WhatsApp, indicá si pudiste tocar Enviar.')
    }catch(error){popup.close();setNotice(invitationOperationError(error))}
  }
  const shown=list.data?.rows ?? []
  return <section className="max-w-6xl">
    <Link to={`/eventos/${eventId}`} className="text-sm text-forest underline underline-offset-4">Volver al evento</Link>
    <header className="mt-8 border-b border-line pb-6"><p className="eyebrow break-words">{title} · INVITACIONES</p><h1 className="mt-3 font-display text-4xl text-forest sm:text-5xl">Tus invitados<span className="text-clay">.</span></h1><p className="mt-3 max-w-2xl text-sm leading-6 text-muted">Buscá a una persona y enviá o reenviá su invitación. Jotopa registra el envío solo cuando confirmás que lo hiciste en WhatsApp.</p></header>
    <div className="mt-5 flex flex-wrap items-center justify-between gap-3"><Link to={`/eventos/${eventId}/invitaciones/plantillas`} className="min-h-11 py-3 text-sm text-forest underline underline-offset-4">Editar textos de invitación y recordatorio</Link><button type="button" className="min-h-11 text-sm text-forest underline" disabled={exportList.isPending||searching||list.isFetching||!list.data?.total} onClick={()=>exportList.mutate()}>{exportList.isPending?'Preparando planilla…':'Descargar lista filtrada'}</button></div>
    <div className="mt-5 rounded-xl border border-line bg-paper p-4"><label className="block text-xs text-muted">Buscar por nombre o teléfono<input type="search" value={searchInput} maxLength={160} onChange={event=>{setSearchInput(event.target.value);setPage(0);setSelected(null)}} className="form-input mt-2" placeholder="Escribí un nombre o teléfono" /></label></div>
    <div className="my-5 flex flex-wrap gap-2" aria-label="Filtrar invitados">{Object.entries(filters).map(([key,label])=><button key={key} type="button" aria-pressed={filter===key} className={`min-h-11 rounded-full border px-4 text-sm ${filter===key?'border-forest bg-forest text-paper':'border-line bg-paper text-forest'}`} onClick={()=>{setFilter(key as RecipientFilter);setPage(0);setSelected(null)}}>{label}</button>)}</div>
    {notice?<p role="status" className="my-4 rounded-lg border border-line bg-paper p-4 text-sm text-forest">{notice}</p>:null}
    {list.isError||templates.isError||outcome.isError||correction.isError||exportList.isError?<p role="alert" className="my-4 text-sm text-clay">{exportList.error?.message==='export_limit'?'La lista supera 10.000 personas. Aplicá un filtro antes de descargar.':invitationOperationError(list.error??templates.error??outcome.error??correction.error??exportList.error)}</p>:null}
    {searching||list.isFetching||templates.isFetching?<p role="status" className="py-6 text-sm text-muted">Buscando invitados…</p>:null}
    {list.data&&!list.isFetching&&!searching?<>{!list.data.available?<p className="mb-5 rounded-lg border border-sand bg-paper p-4 text-sm text-muted">Los envíos están cerrados por la configuración o el plazo del evento. La lista y su planilla siguen disponibles.</p>:null}<p className="mb-3 text-xs text-muted">{list.data.total} {list.data.total===1?'persona':'personas'} · «Sin respuesta» indica asistencia pendiente, aunque el mensaje ya se haya enviado.</p>{shown.length?<ul className="divide-y divide-line rounded-xl border border-line bg-paper">{shown.map(row=><li key={row.guest_id} className="flex flex-wrap items-center justify-between gap-3 p-4 sm:p-5"><div className="min-w-0 flex-1"><p className="break-words font-medium text-forest">{row.full_name}</p><p className="mt-1 text-xs text-muted">{row.phone??'Sin teléfono'} · Cupo {row.party_size}</p><p className="mt-2 text-xs text-muted">{row.sent_at?'Enviado':'Sin enviar'} · {row.open_count>0?'Abrió el enlace':'Sin apertura'} · {row.rsvp_status==='yes'?'Confirmó':row.rsvp_status==='no'?'No asistirá':'Sin respuesta'}{row.opted_out?' · No quiere más mensajes':''}</p></div><div className="flex flex-wrap items-center gap-3"><button type="button" className="min-h-11 text-xs text-forest underline" onClick={()=>setHistory(row)}>Historial</button>{row.sent_at&&row.open_count===0&&row.rsvp_status==='pending'?<details className="text-xs text-clay"><summary className="flex min-h-11 cursor-pointer items-center underline">Corregir estado</summary><p className="max-w-48 py-2 leading-5">Si WhatsApp no permitió enviarlo, quitá la marca anterior.</p><button type="button" className="min-h-11 underline" disabled={correction.isPending} onClick={()=>correction.mutate(row.guest_id)}>Marcar como no enviado</button></details>:null}<button type="button" className="button-primary" disabled={!list.data.available||row.opted_out||row.rsvp_status!=='pending'||row.phone_state!=='valid'||Boolean(attempt)} onClick={()=>{setSelected(row);setNotice('')}}>{row.sent_at?'Reenviar':'Enviar'}</button></div></li>)}</ul>:<p className="rounded-xl border border-dashed border-sand p-8 text-center text-sm text-muted">No hay personas que coincidan con esta búsqueda o filtro.</p>}<nav aria-label="Páginas de invitados" className="mt-4 flex items-center justify-between text-sm"><span>Página {page+1} de {Math.max(1,Math.ceil(list.data.total/25))}</span><div className="flex gap-4"><button type="button" className="min-h-11 underline" disabled={page===0} onClick={()=>setPage(value=>value-1)}>Anterior</button><button type="button" className="min-h-11 underline" disabled={(page+1)*25>=list.data.total} onClick={()=>setPage(value=>value+1)}>Siguiente</button></div></nav></>:null}
    {selected&&!attempt?<section aria-labelledby="message-title" className="fixed inset-x-3 bottom-3 z-40 max-h-[85dvh] overflow-y-auto rounded-2xl border border-line bg-paper p-5 shadow-2xl sm:inset-x-auto sm:right-6 sm:w-[min(32rem,calc(100vw-3rem))]"><div className="flex justify-between gap-4"><div><p className="eyebrow">{selected.sent_at?'RECORDATORIO':'PRIMERA INVITACIÓN'}</p><h2 id="message-title" className="mt-2 font-display text-2xl text-forest">{selected.full_name}</h2></div><button type="button" className="min-h-11 text-sm underline" onClick={()=>setSelected(null)}>Cerrar</button></div>{!chosenTemplate?<p className="mt-4 text-sm text-clay">Falta el texto de este mensaje. <Link to={`/eventos/${eventId}/invitaciones/plantillas`} className="underline">Editar textos</Link></p>:compose.isFetching?<p role="status" className="my-5 text-sm">Preparando mensaje…</p>:compose.isError?<p role="alert" className="my-5 text-sm text-clay">{invitationOperationError(compose.error)}</p>:compose.data?<><p className="mt-3 text-xs text-muted">Texto: {chosenTemplate.name}</p><blockquote className="my-4 max-h-60 overflow-y-auto whitespace-pre-wrap break-words rounded-xl bg-[#eef2e5] p-4 text-sm leading-6 text-forest">{renderMessage(compose.data,appUrl).text.replaceAll(renderMessage(compose.data,appUrl).link,'[enlace personal]')}</blockquote><button type="button" className="button-primary w-full" onClick={()=>{void openWhatsapp()}}>Abrir WhatsApp</button></>:null}</section>:null}
    {attempt?<section aria-labelledby="delivery-confirm-title" className="fixed inset-x-3 bottom-3 z-50 rounded-2xl border border-forest bg-paper p-5 shadow-2xl sm:inset-x-auto sm:right-6 sm:w-[min(30rem,calc(100vw-3rem))]"><p className="eyebrow">{attempt.sentBefore?'REENVÍO':'ENVÍO'} · {attempt.name}</p><h2 id="delivery-confirm-title" className="mt-2 font-display text-2xl text-forest">¿Pudiste enviarlo?</h2><p className="mt-2 text-sm leading-6 text-muted">Solo marcamos «Enviado» si tocaste Enviar dentro de WhatsApp.</p><div className="mt-5 grid gap-3 sm:grid-cols-2"><button type="button" className="button-primary" disabled={outcome.isPending} onClick={()=>outcome.mutate({value:'sent',id:attempt.confirmId})}>Sí, enviado</button><button type="button" className="min-h-11 rounded-lg border border-line text-sm text-forest" disabled={outcome.isPending} onClick={()=>outcome.mutate({value:'not_sent',id:attempt.notSentId})}>No se envió</button></div></section>:null}
    {history?<GuestInvitationHistory eventId={eventId} guestId={history.guest_id} name={history.full_name} timezone={timezone} onClose={()=>setHistory(null)} />:null}
  </section>
}
