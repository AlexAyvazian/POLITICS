const PALETTES = Object.freeze({
  6: Object.freeze(['#d32632','#ff5963','#ff8b9a','#89aeff','#577ccd','#24499a']),
  8: Object.freeze(['#ca0221','#d32632','#ff5963','#ff8b9a','#93c5df','#89aeff','#577ccd','#24499a'])
});
export const SOURCE_PORTAL = 'https://mtgis-portal.geo.census.gov/arcgis';
export const SOURCE_ITEM = '8f41b1ade0634c2391f3bcfcb8173634';
export const DENSITY_LAYERS = Object.freeze([12,13,14,15]);

// Recolor the original Census class-break renderer, not the population data,
// class ranges, geography, water symbol, popup or zoom-dependent visibility.
export function recolorDensityRenderer(original) {
  const colors = PALETTES[original?.classBreakInfos?.length];
  if (original?.field !== 'POPDEN2020' || original?.type !== 'class-breaks' || !colors) {
    throw new Error('Unexpected Census population density renderer');
  }
  const renderer = original.clone();
  renderer.classBreakInfos = renderer.classBreakInfos.map((info,index) => {
    const symbol = info.symbol.clone();
    symbol.color = colors[index];
    return {minValue:info.minValue,maxValue:info.maxValue,label:info.label,description:info.description,symbol};
  });
  return renderer;
}

async function start() {
  const status = document.getElementById('populationStatus');
  const element = document.getElementById('populationMap');
  const routes = {house:'congressional.html',stateSenate:'congressional-state-senate.html',
    stateHouse:'congressional-state-house.html',senate:'congressional-us-senate.html',
    governor:'congressional-governors.html',president:'congressional-president.html'};
  document.querySelectorAll('[data-atlas-layer]').forEach(button => {
    button.addEventListener('click', () => {
      const page = routes[button.dataset.atlasLayer];
      if (page) location.assign(page);
    });
  });
  try {
    const [config, WebMap] = await globalThis.$arcgis.import([
      '@arcgis/core/config.js','@arcgis/core/WebMap.js'
    ]);
    config.portalUrl = SOURCE_PORTAL;
    const map = new WebMap({portalItem:{id:SOURCE_ITEM}});
    await map.load();
    const service = map.allLayers.find(layer => layer.type === 'map-image' &&
      layer.url?.includes('/PL_Press_Release_2020/Population_Theme/MapServer'));
    if (!service) throw new Error('Census population service missing');
    await service.load();
    const updated = DENSITY_LAYERS.map(id => {
      const sublayer = service.findSublayerById(id);
      if (!sublayer) throw new Error('Census population layer missing: '+id);
      return [sublayer,recolorDensityRenderer(sublayer.renderer)];
    });
    for (const [sublayer,renderer] of updated) sublayer.renderer = renderer;
    element.map = map;
    await element.viewOnReady();
    status.hidden = true;
  } catch (error) {
    console.error('Population map could not load',error);
    status.textContent = 'Population map unavailable. Open the original Census map using the source link below.';
    status.hidden = false;
  }
}
if (typeof document !== 'undefined') start();
