import {useState} from 'react'
import type {Invitation} from '../models'

export function PartyDetails({invitation}:{invitation:Invitation}){
  const {guest}=invitation
  const [turns,setTurns]=useState(0)
  return <aside aria-label="Datos de tu invitación" className="iv-personal border-y border-line px-6 py-7 text-center text-forest">
    <p className="iv-personal-capacity">Invitación válida para <strong>{guest.party_size} {guest.party_size===1?'persona':'personas'}</strong>.</p>
    {guest.rsvp_status==='no'?null:guest.table_name?<div className="iv-table-card"><p className="iv-table-kicker">TU LUGAR EN ESTE ENCUENTRO</p><p className="iv-table-name">{guest.table_name}</p></div>:<div className="iv-table-card iv-table-pending"><button className="iv-hourglass-button" type="button" onClick={()=>setTurns(value=>value+1)} aria-label="Girar el reloj de arena"><span className="iv-hourglass-drift"><span className="iv-hourglass-turn" style={{transform:`rotate(${turns*180}deg)`}}><svg viewBox="0 0 48 48" width="40" height="40" fill="none" aria-hidden="true"><path d="M12 7h24M12 41h24M15 8v5c0 6 6 8 9 11-3 3-9 5-9 11v5m18-32v5c0 6-6 8-9 11 3 3 9 5 9 11v5" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"/><path d="M18 15h12c-.7 3.3-3.6 5.4-6 7.6-2.4-2.2-5.3-4.3-6-7.6Zm-1 22c.6-4.2 4-6.4 7-9.1 3 2.7 6.4 4.9 7 9.1H17Z" fill="currentColor" opacity=".55"/></svg></span></span></button><div><p className="iv-table-kicker">TU MESA ESTÁ EN PREPARACIÓN</p><p className="iv-table-wait">Estamos organizando los lugares.</p><p className="iv-table-note">Tu número de mesa aparecerá aquí.</p></div></div>}
  </aside>
}
