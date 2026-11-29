import {useLocation,useParams} from 'react-router'
import {DEFAULT_PROJECTION_OPTIONS,projectionOptionsFromHash} from '../presentation-models'
import {ProjectionSession} from '../components/ProjectionSession'
import '../projection.css'

export function Component(){
  const {slug=''}=useParams(),location=useLocation()
  const options=location.hash?projectionOptionsFromHash(location.hash):DEFAULT_PROJECTION_OPTIONS
  return <ProjectionSession key={slug} slug={slug} initialQr={false} initialOptions={options} />
}
