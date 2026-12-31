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

export interface AtlasSource {
  id: string
  label: [string, string]
  url?: string
}

export const atlasSources = {
  marnet: {
    id: 'marnet',
    label: ['全球海运航道网', 'MARNET sea lanes'],
    url: 'https://github.com/genthalili/searoute-py#data-sources',
  },
  unlocode: {
    id: 'unlocode',
    label: ['联合国港口代码库', 'UN/LOCODE ports'],
    url: 'https://unlocode.unece.org/terms',
  },
  ourairports: {
    id: 'ourairports',
    label: ['全球公开机场库', 'OurAirports'],
    url: 'https://ourairports.com/data/',
  },
  airlineRoutes: {
    id: 'airlineRoutes',
    label: ['全球定期航线库', 'Scheduled airline routes'],
    url: 'https://github.com/Jonty/airline-route-data',
  },
  naturalEarth: {
    id: 'naturalEarth',
    label: ['自然地球公路网', 'Natural Earth 1:10m roads'],
    url: 'https://www.naturalearthdata.com/about/terms-of-use/',
  },
  vatsimFir: {
    id: 'vatsimFir',
    label: ['全球飞行情报区边界', 'Global FIR boundaries'],
    url: 'https://github.com/vatsimnetwork/vatspy-data-project',
  },
  builtinRef: {
    id: 'builtinRef',
    label: ['内置主数据与拓扑', 'Built-in reference & topology'],
  },
} as const satisfies Record<string, AtlasSource>

export const layerSources: Record<GraphLayer, AtlasSource[]> = {
  sea: [atlasSources.marnet],
  air: [atlasSources.airlineRoutes, atlasSources.builtinRef],
  land: [atlasSources.builtinRef],
  road: [atlasSources.naturalEarth],
  airspace: [atlasSources.builtinRef],
  fir: [atlasSources.vatsimFir],
}

export const sourceLabel = (source: AtlasSource, lang: Language) =>
  source.label[lang === 'zh' ? 0 : 1]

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
