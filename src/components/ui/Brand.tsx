import { Link } from 'react-router'

export function Brand() {
  return (
    <Link to="/" aria-label="Jotopa, ir al inicio" className="inline-flex items-center gap-2.5 text-[29px] font-semibold tracking-[-1.5px] text-[#171913]">
      <img src="/favicon.svg" alt="" width="34" height="34" className="size-[34px] shrink-0 rounded-[9px]" />
      jotopa<span className="-ml-2 text-[#d3a500]">.</span>
    </Link>
  )
}

