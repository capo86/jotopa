import {useEffect,useId,useRef,useState} from 'react'

export function InvitationMusic({url}:{url:string}){
  const audio=useRef<HTMLAudioElement>(null)
  const panelId=useId()
  const [failed,setFailed]=useState(false),[expanded,setExpanded]=useState(false),[volume,setVolume]=useState(25)
  useEffect(()=>{
    const music=audio.current
    if(!music)return
    music.volume=0.25
    void music.play().catch(()=>{/* Autoplay may require a first tap. */})
    const pauseForVoice=(event:Event)=>{if(event.target instanceof HTMLMediaElement&&event.target!==music)music.pause()}
    document.addEventListener('play',pauseForVoice,true)
    return()=>{document.removeEventListener('play',pauseForVoice,true);music.pause()}
  },[url])
  const openControls=()=>{
    const music=audio.current
    setExpanded(value=>!value)
    if(!expanded&&music?.paused){
      for(const other of document.querySelectorAll<HTMLMediaElement>('audio,video'))if(other!==music)other.pause()
      setFailed(false)
      void music.play().catch(()=>setFailed(true))
    }
  }
  const changeVolume=(value:number)=>{setVolume(value);if(audio.current)audio.current.volume=value/100}
  return <div className="iv-music"><audio ref={audio} src={url} loop preload="none" onError={()=>setFailed(true)} />
    <button type="button" onClick={openControls} aria-expanded={expanded} aria-controls={panelId} aria-label={expanded?'Cerrar control de volumen':'Abrir control de volumen'}><span aria-hidden="true">♫</span></button>
    {expanded?<div id={panelId} className="iv-music-panel" onKeyDown={event=>{if(event.key==='Escape')setExpanded(false)}}><label className="sr-only" htmlFor={`${panelId}-volume`}>Volumen de la música</label><input id={`${panelId}-volume`} type="range" min="0" max="100" step="1" value={volume} onChange={event=>changeVolume(Number(event.target.value))} /></div>:null}
    {failed?<span className="sr-only" role="status">No pudimos reproducir la música.</span>:null}
  </div>
}
