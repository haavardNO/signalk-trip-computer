'use strict'
module.exports=function configuration(fields){
  const groups=[
    ['Boat profile',['profileSource']],
    ['Propulsion',['engine','secondEngine','rpm','maxRPM','maxLPH','secondMaxRPM','secondMaxLPH']],
    ['Fuel',['tankMode','tank1Path','tank1Name','tank1Litres','tank2Path','tank2Name','tank2Litres']],
    ['Buddy Radar',['buddies']],
    ['Instruments',['scale','gaugeKnots','lowKnots','hysteresis','dockDrive','steeringPath']],
    ['Electrical',['battery','voltageMeasurements','startBattery','portVoltagePath','starboardVoltagePath','dockBattery','invertCurrent','fixedSolar','mobileSolar']],
    ['Energy sources',['victronLayout',...Object.keys(require('./telemetry').powerOptions)]],
    ['Trip detection',['start','seconds','displacement','stop','radius','offMinutes','onMinutes']],
    ['Trip data',['idleRPM','planingKnots','dieselPrice']],
    ['Baltic temperatures',['aftCabinPath','cockpitPath','cabinPath','refrigeratorPath','coolBoxPath']],
    ['Advanced',['parallel','timeout','maxSpeed','history']]
  ]
  const properties={}
  const uiSchema={speedBands:{'ui:widget':'hidden'}}
  for(const [title,keys] of groups)for(const key of keys){
    properties[key]={...fields[key],title:title+' · '+fields[key].title.replace(/^Dock · |^Baltic · /,'')}
  }
  properties.profileSource.description='Loggbok supplies boat and engine details. Keep the Signal K propulsion IDs and sensor paths here.'
  properties.buddies.description='Choose a P2P boat seen in the last minute or enter its MMSI. Reopen configuration to refresh. Display name is optional.'
  properties.tankMode.description='Auto uses Loggbok tanks when available, otherwise the dashboard selection. 1 or 2 forces manual settings. Tank 1 = single or port, tank 2 = starboard.'
  properties.voltageMeasurements.description='Add up to six named voltage readings. An empty list uses the legacy Dock settings below.'
  properties.startBattery.description='Leave blank if there is no start battery sensor. Configured engine voltage paths replace the start battery in Dock.'
  properties.victronLayout.description='Cerbo GX, BMV-712, two SmartSolar controllers, Phoenix IP43 and Shelly EM. Use existing Signal K paths. Optional solar paths override prefixes.'
  properties.scale.description='Enable the server scale on each display to use these limits.'
  properties.parallel.description='Disable for normal operation when Loggbok listens to navigation.tripComputer.active.'
  const manual={profileSource:{enum:['Manual']}}
  for(const key of ['boatName','boatModel','hull','logo','engineCount','engineModel','secondEngineModel'])manual[key]=fields[key]
  properties.speedBands=fields.speedBands
  return {schema:{type:'object',properties,dependencies:{profileSource:{oneOf:[
    {properties:manual},{properties:{profileSource:{enum:['Loggbok']},loggbokBoatId:fields.loggbokBoatId}}
  ]}}},uiSchema}
}
