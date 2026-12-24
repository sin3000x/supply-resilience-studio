import { describe, expect, it } from 'vitest'
import { recomputeAnchorExposure, validateLaneCatalog } from '../laneCatalogService'

describe('laneCatalogService', () => {
  it('recomputes anchor exposure across primary and alternate paths', () => {
    const exposure = recomputeAnchorExposure([
      { id: 'p1', role: 'primary', anchors: ['port:CNSZX', 'choke:HORMUZ', 'port:AEJEA'] },
      { id: 'p2', role: 'primary', anchors: ['port:CNSZX', 'port:AEJEA'] },
      { id: 'a1', role: 'alternate', anchors: ['port:CNSZX', 'port:OMSLL', 'port:AEJEA'] },
    ])
    expect(exposure).toEqual({
      'choke:HORMUZ': 'main',
      'port:AEJEA': 'must',
      'port:CNSZX': 'must',
      'port:OMSLL': 'alt_only',
    })
  })

  it('supports secondary_alternate role in validation and anchor exposure', () => {
    const valid = validateLaneCatalog([
      {
        id: 'CNSNZ-AEDXB',
        origin: 'site:CNSNZ',
        destination: 'site:AEDXB',
        basis: 'verified',
        modes: {
          air: {
            confidence: 'high',
            anchor_exposure: {},
            paths: [
              { id: 'p1', role: 'primary', anchors: ['airport:SZX', 'airport:DXB'] },
              { id: 'a1', role: 'alternate', anchors: ['airport:SZX', 'airport:MCT'] },
              { id: 's1', role: 'secondary_alternate', anchors: ['airport:SZX', 'airport:CAI', 'port:EGALY'] },
            ],
          },
        },
      },
    ])
    expect(valid[0].modes.air?.anchor_exposure).toEqual({
      'airport:CAI': 'alt_only',
      'airport:DXB': 'must',
      'airport:MCT': 'alt_only',
      'airport:SZX': 'must',
      'port:EGALY': 'alt_only',
    })
  })

  it('validates a well-formed lane catalog and rejects duplicate OD pairs', () => {
    const valid = validateLaneCatalog([
      {
        id: 'CNSNZ-AEDXB',
        origin: 'site:CNSNZ',
        destination: 'site:AEDXB',
        basis: 'verified',
        modes: {
          sea: {
            confidence: 'high',
            anchor_exposure: {},
            paths: [{ id: 'p1', role: 'primary', anchors: ['port:CNSZX', 'port:AEJEA'] }],
          },
        },
      },
    ])
    expect(valid).toHaveLength(1)
    expect(valid[0].modes.sea?.anchor_exposure).toEqual({
      'port:AEJEA': 'must',
      'port:CNSZX': 'must',
    })

    expect(() =>
      validateLaneCatalog([valid[0], { ...valid[0], id: 'DUP-ID' }]),
    ).toThrow('duplicate lane')
  })

  it('rejects unknown endpoints or anchors when references are provided', () => {
    expect(() =>
      validateLaneCatalog(
        [
          {
            id: 'BAD-LANE',
            origin: 'site:UNKNOWN',
            destination: 'site:AEDXB',
            basis: 'reference',
            modes: {
              sea: {
                confidence: 'medium',
                anchor_exposure: {},
                paths: [{ id: 'p1', role: 'primary', anchors: ['port:CNSZX'] }],
              },
            },
          },
        ],
        {
          anchors: new Set(['port:CNSZX']),
          endpoints: new Set(['site:AEDXB']),
        },
      ),
    ).toThrow('endpoint')
  })

  it('normalizes and preserves valid customs and segment resources', () => {
    const valid = validateLaneCatalog([
      {
        id: 'CNSNZ-AEDXB',
        origin: 'site:CNSNZ',
        destination: 'site:AEDXB',
        basis: 'verified',
        modes: {
          sea: {
            confidence: 'high',
            anchor_exposure: {},
            paths: [
              {
                id: 'p1',
                role: 'primary',
                anchors: ['port:CNYTN', 'port:AEJEA'],
                resources: {
                  customs: {
                    'port:AEJEA': ['  DP World Broker ', 'Al Futtaim', 'DP World Broker', '  '],
                    'port:CNYTN': [],
                  },
                  segments: {
                    'port:CNYTN>port:AEJEA': ['COSCO', 'Maersk', 'COSCO'],
                    'city:CNSNZ>port:CNYTN': [''],
                  },
                },
              },
            ],
          },
        },
      },
    ])

    expect(valid[0].modes.sea?.paths[0].resources).toEqual({
      customs: {
        'port:AEJEA': ['DP World Broker', 'Al Futtaim'],
      },
      segments: {
        'port:CNYTN>port:AEJEA': ['COSCO', 'Maersk'],
      },
    })
  })

  it('omits resources when empty and rejects malformed resource payloads', () => {
    const empty = validateLaneCatalog([
      {
        id: 'CNSNZ-AEDXB',
        origin: 'site:CNSNZ',
        destination: 'site:AEDXB',
        basis: 'verified',
        modes: {
          sea: {
            confidence: 'high',
            anchor_exposure: {},
            paths: [
              {
                id: 'p1',
                role: 'primary',
                anchors: ['port:CNYTN', 'port:AEJEA'],
                resources: { customs: { 'port:AEJEA': ['   '] }, segments: {} },
              },
            ],
          },
        },
      },
    ])
    expect(empty[0].modes.sea?.paths[0].resources).toBeUndefined()

    const badPayloads = [
      { resources: 'invalid' },
      { resources: { customs: { 'bad key!': ['Broker A'] } } },
      { resources: { segments: { 'port:CNYTN': ['COSCO'] } } },
      { resources: { segments: { 'port:CNYTN>port:AEJEA': 'COSCO' } } },
      { resources: { customs: { 'port:AEJEA': [123] } } },
    ]
    for (const extra of badPayloads) {
      expect(() =>
        validateLaneCatalog([
          {
            id: 'CNSNZ-AEDXB',
            origin: 'site:CNSNZ',
            destination: 'site:AEDXB',
            basis: 'verified',
            modes: {
              sea: {
                confidence: 'high',
                anchor_exposure: {},
                paths: [{ id: 'p1', role: 'primary', anchors: ['port:CNYTN', 'port:AEJEA'], ...extra }],
              },
            },
          },
        ]),
      ).toThrow('resources')
    }
  })
})
