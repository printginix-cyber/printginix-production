import assert from 'node:assert/strict';
import {blankPlacement,checkedPlacement,placementPrice} from './placement.mjs';
const png='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a0uoAAAAASUVORK5CYII=';
const v=blankPlacement();v.layers.push({id:'test',side:'Front',name:'Logo',method:'DTF',pricing:'area',rate:500,width:20,height:30,x:22.5,y:30,rotation:0,image:png},{id:'back',side:'Back',name:'Back',method:'Vinyl',pricing:'fixed',rate:25,width:10,height:10,x:20,y:20,rotation:15,image:png});v.garment=50;v.setup=20;
const checked=checkedPlacement(v);assert.equal(checked.layers.length,2);assert.deepEqual(placementPrice(checked,3,'Urgent'),{printing:5500,each:10500,base:33500,urgent:10050,total:43550});
assert.throws(()=>checkedPlacement({...v,layers:[{...v.layers[0],x:0}]}),/extends/);assert.throws(()=>checkedPlacement({...v,layers:[{...v.layers[0],image:'data:image/svg+xml;base64,AAAA'}]}));assert.throws(()=>checkedPlacement({...v,layers:[{...v.layers[0],rate:-1}]}));assert.throws(()=>checkedPlacement({...v,layers:[...v.layers,v.layers[0]]}),/Duplicate/);
console.log('PASS placement validation, rotated bounds, multiple sides, area and fixed pricing, garment/setup and urgent once');
