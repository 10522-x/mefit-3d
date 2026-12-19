import * as THREE from 'three';
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js';
import { OBJExporter } from 'three/examples/jsm/exporters/OBJExporter.js';
import { BodyMeasurements } from '../types/body';

function triggerDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function exportBodyProfileJSON(m: BodyMeasurements): void {
  const payload = {
    schema: 'mefit-3d-body-profile/v1',
    exportedAt: new Date().toISOString(),
    measurementsCm: m,
  };
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
  triggerDownload(blob, `mefit-3d-body-${m.gender}-${m.height}cm.json`);
}

export function exportMeshAsOBJ(
  bodyGeometry: THREE.BufferGeometry,
  garmentGeometries: THREE.BufferGeometry[] | null,
  filenameBase: string
): void {
  const group = new THREE.Group();
  const bodyMesh = new THREE.Mesh(
    bodyGeometry.clone(),
    new THREE.MeshStandardMaterial({ name: 'BodyMannequin' })
  );
  bodyMesh.name = 'ParametricHumanBody';
  group.add(bodyMesh);

  if (garmentGeometries) {
    garmentGeometries.forEach((g, idx) => {
      const m = new THREE.Mesh(
        g.clone(),
        new THREE.MeshStandardMaterial({ name: `GarmentPanel_${idx + 1}` })
      );
      m.name = `GarmentPanel_${idx + 1}`;
      group.add(m);
    });
  }

  const exporter = new OBJExporter();
  const objText = exporter.parse(group);
  const blob = new Blob([objText], { type: 'text/plain;charset=utf-8' });
  triggerDownload(blob, `${filenameBase}.obj`);
}

export function exportMeshAsGLB(
  bodyGeometry: THREE.BufferGeometry,
  garmentGeometries: THREE.BufferGeometry[] | null,
  bodyColorHex: string,
  garmentColorHex: string,
  filenameBase: string
): Promise<void> {
  return new Promise((resolve, reject) => {
    const scene = new THREE.Scene();
    const bodyMesh = new THREE.Mesh(
      bodyGeometry.clone(),
      new THREE.MeshStandardMaterial({
        name: 'ParametricBody',
        color: new THREE.Color(bodyColorHex),
        roughness: 0.62,
        metalness: 0.02,
      })
    );
    bodyMesh.name = 'ParametricHumanBody';
    scene.add(bodyMesh);

    if (garmentGeometries) {
      const mat = new THREE.MeshStandardMaterial({
        name: 'StitchedGarment',
        color: new THREE.Color(garmentColorHex),
        roughness: 0.85,
        side: THREE.DoubleSide,
      });
      garmentGeometries.forEach((g, idx) => {
        const m = new THREE.Mesh(g.clone(), mat);
        m.name = `GarmentPanel_${idx + 1}`;
        scene.add(m);
      });
    }

    const exporter = new GLTFExporter();
    exporter.parse(
      scene,
      (result) => {
        if (result instanceof ArrayBuffer) {
          const blob = new Blob([result], { type: 'model/gltf-binary' });
          triggerDownload(blob, `${filenameBase}.glb`);
          resolve();
        } else {
          const blob = new Blob([JSON.stringify(result)], { type: 'application/json' });
          triggerDownload(blob, `${filenameBase}.gltf`);
          resolve();
        }
      },
      (err) => reject(err),
      { binary: true }
    );
  });
}
