import {useState} from 'react'
import {useQuery} from '@tanstack/react-query'
import {Link} from 'react-router'
import {fetchTemplates} from '../api'
import {invitationOperationError} from '../models'
import type {Template} from '../models'
import {TemplateForm} from './TemplateForm'

export function TemplatesWorkspace({eventId,title}:{eventId:string;title:string}){
  const [editor,setEditor]=useState<Template|null>(null)
  const query=useQuery({queryKey:['message-templates',eventId],queryFn:({signal})=>fetchTemplates(eventId,signal),retry:false})
  const initial=query.data?.find(item=>item.name!=='Recordatorio amable')
  const reminder=query.data?.find(item=>item.name==='Recordatorio amable')
  const others=query.data?.filter(item=>item.id!==initial?.id&&item.id!==reminder?.id)??[]
  return <section className="max-w-4xl"><Link to={`/eventos/${eventId}/invitaciones`} className="text-sm text-forest underline underline-offset-4">Volver a invitados</Link><p className="eyebrow mt-8 break-words">{title} · MENSAJES</p><h1 className="mt-3 font-display text-4xl text-forest sm:text-5xl">Dos mensajes, un encuentro.</h1><p className="mt-4 max-w-2xl text-sm leading-7 text-muted">Editá el texto de la primera invitación y el del recordatorio. Jotopa agrega el nombre y el enlace personal al preparar cada mensaje.</p>
    {query.isFetching?<p role="status" className="my-6 text-sm text-muted">Cargando mensajes…</p>:null}
    {query.isError?<p role="alert" className="my-5 text-sm text-clay">{invitationOperationError(query.error)}</p>:null}
    {editor?<div className="mt-7"><TemplateForm key={editor.id} eventId={eventId} template={editor} purpose={editor.id===reminder?.id?'reminder':editor.id===initial?.id?'initial':undefined} onClose={()=>setEditor(null)} /></div>:null}
    <div className="mt-7 grid gap-5 sm:grid-cols-2">{([{template:initial,label:'Primera invitación',hint:'Se usa cuando todavía no se registró un envío.'},{template:reminder,label:'Recordatorio',hint:'Se usa al reenviar a alguien que todavía no respondió.'}] as const).map(({template,label,hint})=><article key={label} className="min-w-0 rounded-xl border border-line bg-paper p-5 sm:p-6"><p className="eyebrow">{label}</p><p className="mt-2 text-xs leading-5 text-muted">{hint}</p>{template?<><p className="mt-4 max-h-44 overflow-auto whitespace-pre-wrap break-words border-l-2 border-sand pl-4 text-sm leading-6 text-forest">{template.body}</p><button type="button" className="mt-4 min-h-11 text-sm text-forest underline" onClick={()=>setEditor(template)}>Editar texto</button></>:<p className="mt-4 text-sm text-clay">No hay un texto disponible. Actualizá la página para volver a cargarlo.</p>}</article>)}</div>
    {others.length?<details className="mt-7 rounded-xl border border-line bg-paper p-5"><summary className="cursor-pointer text-sm text-forest">Otras plantillas guardadas · {others.length}</summary><ul className="mt-3 divide-y divide-line">{others.map(template=><li key={template.id} className="flex items-center justify-between gap-4 py-3"><span className="min-w-0 break-words text-sm">{template.name}</span><button type="button" className="min-h-11 text-sm text-forest underline" onClick={()=>setEditor(template)}>Editar</button></li>)}</ul></details>:null}
  </section>
}
