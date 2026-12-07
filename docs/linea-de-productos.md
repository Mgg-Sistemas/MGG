# Línea de productos GT y MGG

MGG consume los activos compartidos de Recepciones, Pedidos y Maquinaria (Reporte Dinámico de Bitácora) de Golden Touch. El archivo
`product-line.lock.json` registra el commit y la huella de cada activo. Los
archivos fijados se distribuyen en MGG para que su compilación sea autónoma.

Los formularios operativos conservan sus datos por centro, permisos, consultas y
reportes propios. La hora de Caracas, el criterio de numeración y el control
para editar la fecha del resumen comparten el mismo contrato con GT.

## Verificar y adoptar una versión

- Integridad local y en GitHub Actions: `node scripts/product-line.mjs --check`.
- Actualización desde el repositorio GT local:
  `node scripts/product-line.mjs --sync ../Golden-Touch-1127-CA <commit-completo>`.
- Revisa el cambio, prueba el flujo de Recepciones en MGG y confirma juntos
  el archivo de bloqueo y los activos actualizados. Para cambiar la lógica
  compartida, empieza por la fuente canónica en GT.

[Fuente canónica y proceso de cambios](https://github.com/Mgg-Sistemas/Golden-Touch-1127-CA/blob/main/docs/linea-de-productos.md)
