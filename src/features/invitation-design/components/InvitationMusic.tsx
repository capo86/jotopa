import {useEffect,useId,useRef,useState} from 'react'

export function InvitationMusic({url}:{url:string}){
  const audio=useRef<HTMLAudioElement>(null)
  const panelId=useId()
  const [playing,setPlaying]=useState(false),[failed,setFailed]=useState(false),[expanded,setExpanded]=useState(false),[volume,setVolume]=useState(25)
  useEffect(()=>{
    const music=audio.current
    if(!music)return
    music.volume=0.25
    void music.play().catch(()=>setPlaying(false))
    const pauseForVoice=(event:Event)=>{if(event.target instanceof HTMLMediaElement&&event.target!==music)music.pause()}
    document.addEventListener('play',pauseForVoice,true)
    return()=>{document.removeEventListener('play',pauseForVoice,true);music.pause()}
  },[url])
  const toggle=()=>{
    const music=audio.current
    if(!music)return
    if(!music.paused){music.pause();return}
    for(const other of document.querySelectorAll<HTMLMediaElement>('audio,video'))if(other!==music)other.pause()
    setFailed(false)
    void music.play().catch(()=>setFailed(true))
  }
  const changeVolume=(value:number)=>{setVolume(value);if(audio.current)audio.current.volume=value/100}
  return <div className="iv-music"><audio ref={audio} src={url} loop preload="none" onPlay={()=>setPlaying(true)} onPause={()=>setPlaying(false)} onError={()=>setFailed(true)} />
    <button type="button" onClick={()=>setExpanded(value=>!value)} aria-expanded={expanded} aria-controls={panelId} aria-label={expanded?'Cerrar controles de música':'Abrir controles de música'}><span aria-hidden="true">♫</span></button>
    {expanded?<div id={panelId} className="iv-music-panel" role="group" aria-label="Controles de música" onKeyDown={event=>{if(event.key==='Escape')setExpanded(false)}}><label htmlFor={`${panelId}-volume`}>Volumen <span>{volume}%</span></label><input id={`${panelId}-volume`} type="range" min="0" max="100" step="1" value={volume} onChange={event=>changeVolume(Number(event.target.value))} /><button type="button" onClick={toggle}>{playing?'Pausar':'Reproducir'}</button>{failed?<p role="status">No pudimos reproducir la música.</p>:null}</div>:null}
  </div>
}
