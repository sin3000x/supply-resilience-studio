import { useEffect, useState } from 'react'
import type { GraphLayer, GraphLayers } from '../../map/types'
import type { Language } from '../../types'
import { multimodalDataService } from '../../services/multimodalDataService'

export const atlasLayers: GraphLayer[] = ['sea','air','land','road','airspace','fir']
const names: Record<GraphLayer,[string,string]> = {
  sea:['海运航道','Sea lanes'],air:['航空航线','Air routes'],land:['陆铁走廊','Land and rail'],
  road:['全球公路','Global roads'],airspace:['空域范围','Airspace regions'],fir:['全球 FIR 空域','Global FIRs'],
}
export const layerName = (layer:GraphLayer, lang:Language) => names[layer][lang==='zh'?0:1]

export function useGraphLayers(requested:GraphLayer[]) {
  const key=[...new Set(requested)].sort().join(',')
  const [loaded,setLoaded]=useState<Partial<GraphLayers>>({})
  const [errors,setErrors]=useState<Partial<Record<GraphLayer,string>>>({})
  useEffect(()=>{
    let current=true
    for (const layer of key.split(',').filter(Boolean) as GraphLayer[]) {
      multimodalDataService.layer(layer).then(data=>{
        if(current){
          setLoaded(previous=>previous[layer]===data ? previous : {...previous,[layer]:data})
          setErrors(previous=>previous[layer]?{...previous,[layer]:undefined}:previous)
        }
      },error=>{if(current)setErrors(previous=>({...previous,[layer]:String(error)}))})
    }
    return ()=>{current=false}
  },[key])
  return {loaded,errors,loading:requested.filter(layer=>!loaded[layer]&&!errors[layer])}
}
