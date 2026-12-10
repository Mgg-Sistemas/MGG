import { describe, it, expect } from 'vitest';
import type { Usuario, Orden } from '@/shared/lib/types';
import { participaCompras, referenciasDelivery, validarTextoDelivery } from './chatDeliveryScope';
const u = { id:'u1',nombre:'Ana',apellido:'López',email:'ana@demo.test',role:'compras_nuevo',estado:'activo',departamento:'Abastecimiento' } as Usuario;
const permisos = { pedidos: { lectura:true, escritura:true, full:false } };
const orden = {codigo:'SP-2026-001',oc_codigo:'OC-2026-001',items:[{nombre:'Tornillo'}],proveedor_id:'p1',almacen_destino:'Los Pinos'} as Orden;
const refs=referenciasDelivery(orden,{nombre:'Proveedor de prueba',direccion:'Calle 1'});
const personas=[{usuario:u,link:'#/app/pedidos?detalle=orden1'}];
describe('alcance exclusivo del chat desde Delivery',()=>{
 it('usa permisos y no el nombre del departamento o del rol',()=>{
  expect(participaCompras(u,permisos,false)).toBe(true);
  expect(participaCompras({...u,departamento:'Transporte',role:'rol_futuro'},permisos,false)).toBe(true);
  expect(participaCompras({...u,departamento:'Compras'}, {},false)).toBe(false);
 });
 it('excluye solo lectura, inactivos, bloqueados, archivados y rutas de PC inaccesibles',()=>{
  expect(participaCompras(u,{pedidos:{lectura:true,escritura:false,full:false}},false)).toBe(false);
  expect(participaCompras(u,permisos,true)).toBe(false);
  for(const cambio of [{estado:'inactivo' as const},{bloqueado:true},{archivado_en:'2026-12-10'}]) expect(participaCompras({...u,...cambio},permisos,false)).toBe(false);
 });
 it('respeta el administrador activo y full control',()=>{
  expect(participaCompras({...u,role:'admin'}, {},true)).toBe(true);
  expect(participaCompras(u,{pedidos:{lectura:false,escritura:false,full:true}},false)).toBe(true);
 });
 it('solo construye referencias de esta orden',()=>{
  expect(refs.map(r=>r.codigo)).toEqual(['OC-2026-001','SP-2026-001','ITEM-1','PROVEEDOR','UBICACION']);
  expect(refs.find(r=>r.codigo==='ITEM-1')?.textoInsercion).toContain('Tornillo');
  expect(referenciasDelivery({...orden,items:[],proveedor_id:null,almacen_destino:null})).toHaveLength(2);
 });
 it('resuelve únicamente nombres completos o correos verificados, sin duplicados',()=>{
  expect(validarTextoDelivery('@Ana López revisa #ITEM-1. @ana@demo.test',personas,refs)).toEqual(personas);
 });
 it('rechaza menciones manuales fuera del flujo y prefijos de correo',()=>{
  for(const mensaje of ['@tesoreria@demo.test revisa','@Desconocido revisa','@ana@demo.test.evil revisa','@Ana Perez revisa']) expect(()=>validarTextoDelivery(mensaje,personas,refs)).toThrow('Compras');
 });
 it('rechaza nombres homónimos y permite identificar por correo',()=>{
  const duplicados=[...personas,{usuario:{...u,id:'u2',email:'otra@demo.test'},link:'#/app/pedidos'}];
  expect(()=>validarTextoDelivery('@Ana López hola',duplicados,refs)).toThrow('Compras');
  expect(validarTextoDelivery('@ana@demo.test hola',duplicados,refs)).toEqual(personas);
 });
 it('no admite órdenes ajenas, comandos generales ni ítems inexistentes escritos a mano',()=>{
  for(const texto of ['ver #OC-2026-002','ver #GF-2026-001','ver #ITEM-2','ver #OC-']) expect(()=>validarTextoDelivery(texto,personas,refs)).toThrow('Solo puedes');
  expect(validarTextoDelivery('Ver #PROVEEDOR y #UBICACION de #OC-2026-001',personas,refs)).toEqual([]);
 });
 it('sin participantes no admite ninguna mención',()=>{
  expect(()=>validarTextoDelivery('@ana@demo.test',[],refs)).toThrow('Compras');
 });
});