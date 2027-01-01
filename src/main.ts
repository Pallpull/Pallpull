import * as THREE from 'three';
import { parseGPX, type GPXRoute } from './gpx';
import { fetchDemGrid, sampleDemElevation, sampleDemHeight, type DemGrid } from './dem';
import { collectRelationMemberWayIds, fetchOsmWays, getOsmCacheEntry, setOsmCacheEntry } from './osm';
import { conformGeometryToTerrain } from './terrain-geometry';
import { calculateOsmChunkSizeWorld, longitudeScaleFactor } from './map-scale';
import { fetchRouteImagery, type RouteImageryPhoto, type RouteMapFeature } from './imagery';
import './style.css';

const app = document.querySelector<HTMLDivElement>('#app')!;
const loading = document.querySelector<HTMLDivElement>('#loading')!;
const startScreen = document.querySelector<HTMLDivElement>('#start-screen')!;
const hud = document.querySelector<HTMLDivElement>('#hud')!;
const pauseLayer = document.querySelector<HTMLDivElement>('#pause')!;
const touchControls = document.querySelector<HTMLDivElement>('#touch-controls')!;
const pauseButton = document.querySelector<HTMLButtonElement>('#pause-button')!;
const elevationLabel = document.querySelector<HTMLElement>('#elevation')!;
const routeProgressLabel = document.querySelector<HTMLElement>('#route-progress')!;
const routeStatusLabel = document.querySelector<HTMLElement>('#route-status')!;
const staminaFill = document.querySelector<HTMLElement>('#stamina-fill')!;
const staminaValue = document.querySelector<HTMLElement>('#stamina-value')!;
const weatherLabel = document.querySelector<HTMLElement>('#weather-label')!;
const timeLabel = document.querySelector<HTMLElement>('#time-label')!;
const gearSelect = document.querySelector<HTMLSelectElement>('#gear')!;


const scene = new THREE.Scene();
scene.background = new THREE.Color(0x9eb6b2);
scene.fog = new THREE.Fog(0x9eb6b2, 48, 190);
const camera = new THREE.PerspectiveCamera(58, innerWidth / innerHeight, 0.1, 350);
const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(devicePixelRatio, 1.7));
renderer.setSize(innerWidth, innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.outputColorSpace = THREE.SRGBColorSpace;
app.prepend(renderer.domElement);

scene.add(new THREE.HemisphereLight(0xdce9e4, 0x455344, 2.0));
const sun = new THREE.DirectionalLight(0xffedcf, 2.3);
sun.position.set(-35, 55, 25); sun.castShadow = true; sun.shadow.mapSize.set(1024,1024);
sun.shadow.camera.left=-65;sun.shadow.camera.right=65;sun.shadow.camera.top=65;sun.shadow.camera.bottom=-65;
scene.add(sun);

// Stage 3: simulated time, weather, stamina and equipment load.
const ambientLight = scene.children.find((item) => item instanceof THREE.HemisphereLight) as THREE.HemisphereLight;
let gameMinutes = 6 * 60;
let stamina = 100;
let weather: 'Cerah' | 'Berawan' | 'Hujan' = 'Cerah';
let weatherTimer = 95;
let rainVisible = false;
const rainCount = 420;
const rainPositions = new Float32Array(rainCount * 3);
for (let i = 0; i < rainCount; i += 1) {
  rainPositions[i * 3] = (Math.random() - .5) * 110;
  rainPositions[i * 3 + 1] = Math.random() * 45 + 4;
  rainPositions[i * 3 + 2] = (Math.random() - .5) * 110;
}
const rainGeometry = new THREE.BufferGeometry();
rainGeometry.setAttribute('position', new THREE.BufferAttribute(rainPositions, 3));
const rain = new THREE.Points(rainGeometry, new THREE.PointsMaterial({ color: 0xb7d4df, size: .12, transparent: true, opacity: .7 }));
rain.visible = false;
scene.add(rain);

function gearStats(): { maxStamina: number; drain: number; recovery: number; speed: number } {
  const gear = gearSelect.value;
  if (gear === 'light') return { maxStamina: 100, drain: 10, recovery: 19, speed: 1.08 };
  if (gear === 'heavy') return { maxStamina: 125, drain: 15, recovery: 13, speed: .88 };
  return { maxStamina: 112, drain: 12, recovery: 16, speed: 1 };
}
function setWeather(next: 'Cerah' | 'Berawan' | 'Hujan'): void {
  weather = next;
  rainVisible = next === 'Hujan';
  rain.visible = rainVisible;
  weatherLabel.textContent = next.toUpperCase();
}
function updateEnvironment(dt: number): void {
  gameMinutes = (gameMinutes + dt) % 1440;
  const hour = Math.floor(gameMinutes / 60);
  const minute = Math.floor(gameMinutes % 60);
  timeLabel.textContent = `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;
  const daylight = THREE.MathUtils.clamp((Math.sin((gameMinutes / 1440) * Math.PI * 2 - Math.PI / 2) + .18) / 1.18, 0.08, 1);
  const night = 1 - daylight;
  sun.intensity = .25 + daylight * 2.05;
  ambientLight.intensity = .45 + daylight * 1.55;
  sun.color.setRGB(1, .72 + daylight * .2, .55 + daylight * .42);
  scene.background = new THREE.Color(0x101b2b).lerp(new THREE.Color(0x9eb6b2), daylight);
  (scene.fog as THREE.Fog).color.copy(scene.background as THREE.Color);
  const weatherDim = weather === 'Hujan' ? .58 : weather === 'Berawan' ? .82 : 1;
  sun.intensity *= weatherDim;
  ambientLight.intensity *= weatherDim;
  (scene.fog as THREE.Fog).far = weather === 'Hujan' ? 105 : 190 - night * 35;
  weatherTimer -= dt;
  if (weatherTimer <= 0) {
    const roll = Math.random();
    setWeather(roll < .52 ? 'Cerah' : roll < .82 ? 'Berawan' : 'Hujan');
    weatherTimer = 75 + Math.random() * 100;
  }
  if (rainVisible) {
    const positions = rain.geometry.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < rainCount; i += 1) {
      let y = positions.getY(i) - dt * 23;
      if (y < 0) {
        y = 35 + Math.random() * 12;
        positions.setX(i, player.position.x + (Math.random() - .5) * 100);
        positions.setZ(i, player.position.z + (Math.random() - .5) * 100);
      }
      positions.setY(i, y);
    }
    positions.needsUpdate = true;
    rain.position.set(player.position.x, 0, player.position.z);
  }
}


let activeDemGrid: DemGrid | null = null;
let terrainMesh: THREE.Mesh | null = null;
const groundAnchors: { object: THREE.Object3D; x: number; z: number; offset: number }[] = [];
let worldScale = 1;
let routeCenterLat = 0;
let routeCenterLon = 0;

function terrainHeight(x:number,z:number):number {
  if (activeDemGrid) return sampleDemHeight(activeDemGrid, x, z);
  const broad = 3.2*Math.sin(x*.045)*Math.cos(z*.038)+2.1*Math.sin((x+z)*.075);
  const ridge = 8*Math.exp(-Math.pow((x+z*.35-28)/22,2));
  const hill = 13*Math.exp(-((x-42)**2+(z+58)**2)/1700);
  return broad+ridge+hill-2;
}
function terrainVertexColor(x: number, z: number): THREE.Color {
  const step = 1.15;
  const dx = (terrainHeight(x + step, z) - terrainHeight(x - step, z)) / (step * 2);
  const dz = (terrainHeight(x, z + step) - terrainHeight(x, z - step)) / (step * 2);
  const slope = Math.hypot(dx, dz);
  const height = terrainHeight(x, z);
  const grass = new THREE.Color(0x63795b);
  const alpine = new THREE.Color(0x777d69);
  const exposedRock = new THREE.Color(0x77756b);
  const highBlend = THREE.MathUtils.smoothstep(height, 5, 18) * 0.48;
  const rockBlend = THREE.MathUtils.smoothstep(slope, 0.32, 0.9);
  return grass.lerp(alpine, highBlend).lerp(exposedRock, rockBlend);
}

function updateTerrainGeometry(): void {
  if (!terrainMesh) return;
  const geometry = terrainMesh.geometry;
  const position = geometry.attributes.position as THREE.BufferAttribute;
  const colors = new Float32Array(position.count * 3);
  for (let i = 0; i < position.count; i += 1) {
    const x = position.getX(i), z = position.getZ(i);
    position.setY(i, terrainHeight(x, z));
    const color = terrainVertexColor(x, z);
    colors[i * 3] = color.r;
    colors[i * 3 + 1] = color.g;
    colors[i * 3 + 2] = color.b;
  }
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  position.needsUpdate = true;
  geometry.computeVertexNormals();
  geometry.computeBoundingSphere();
}

function makeTerrain(quality:string) {
  const segments = quality==='low'?96:quality==='high'?210:165;
  const geo = new THREE.PlaneGeometry(240,240,segments,segments);
  geo.rotateX(-Math.PI/2);
  const pos=geo.attributes.position;
  for(let i=0;i<pos.count;i++){const x=pos.getX(i),z=pos.getZ(i);pos.setY(i,terrainHeight(x,z));}
  const colors = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i += 1) {
    const color = terrainVertexColor(pos.getX(i), pos.getZ(i));
    colors[i * 3] = color.r; colors[i * 3 + 1] = color.g; colors[i * 3 + 2] = color.b;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.computeVertexNormals();
  const mat=new THREE.MeshStandardMaterial({color:0xffffff,vertexColors:true,roughness:1,flatShading:true});
  const mesh=new THREE.Mesh(geo,mat);mesh.receiveShadow=true;scene.add(mesh);terrainMesh=mesh;
  // Distant mountain silhouettes provide a layered skyline beyond the DEM tile.
  for(let i=0;i<7;i++){
    const angle=i/7*Math.PI*2, radius=105+Math.random()*20;
    const h=24+Math.random()*24;
    const g=new THREE.ConeGeometry(24+Math.random()*12,h,5);
    const m=new THREE.Mesh(g,new THREE.MeshStandardMaterial({color:i%2?0x657c78:0x71847b,flatShading:true}));
    m.position.set(Math.cos(angle)*radius,h/2-1,Math.sin(angle)*radius);scene.add(m);
  }
}
makeTerrain('medium');

const trunkMat=new THREE.MeshStandardMaterial({color:0x594634,flatShading:true});
const leafMats=[0x315b43,0x426a4a,0x536f4c].map(c=>new THREE.MeshStandardMaterial({color:c,flatShading:true}));
function tree(x:number,z:number,scale=1){
  const y=terrainHeight(x,z);
  const trunk=new THREE.Mesh(new THREE.CylinderGeometry(.16*scale,.24*scale,1.8*scale,5),trunkMat);
  trunk.position.set(x,y+.9*scale,z);trunk.castShadow=true;scene.add(trunk);groundAnchors.push({object:trunk,x,z,offset:.9*scale});
  const crown=new THREE.Mesh(new THREE.ConeGeometry(1.25*scale,3.5*scale,6),leafMats[Math.floor(Math.random()*leafMats.length)]);
  crown.position.set(x,y+3.1*scale,z);crown.castShadow=true;scene.add(crown);groundAnchors.push({object:crown,x,z,offset:3.1*scale});
}
const treeCount=260;
for(let i=0;i<treeCount;i++){
  const x=(Math.random()-.5)*205,z=(Math.random()-.5)*205;
  if(Math.abs(x)<5 && z<18 && z>-70)continue;
  tree(x,z,.65+Math.random()*.65);
}
// trail ribbon
const trailPts:THREE.Vector3[]=[];
for(let i=0;i<=100;i++){const z=24-i*1.25,x=Math.sin(i*.055)*4;trailPts.push(new THREE.Vector3(x,terrainHeight(x,z)+.13,z));}
const trailGeo=new THREE.BufferGeometry().setFromPoints(trailPts);
let trail=new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(trailPts),160,1.15,5,false),new THREE.MeshStandardMaterial({color:0x9a8768,roughness:1}));
scene.add(trail);
function refreshGroundObjects(): void {
  for (const anchor of groundAnchors) anchor.object.position.y = terrainHeight(anchor.x, anchor.z) + anchor.offset;
  const points = trailPts.map((point) => new THREE.Vector3(point.x, terrainHeight(point.x, point.z) + .13, point.z));
  const oldGeometry = trail.geometry;
  trail.geometry = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points), 160, 1.15, 5, false);
  oldGeometry.dispose();
}

// Character group
const player=new THREE.Group();
player.rotation.order = 'YXZ';
scene.add(player);
const bodyMat=new THREE.MeshStandardMaterial({color:0xd45a36,roughness:.85,flatShading:true});
const darkMat=new THREE.MeshStandardMaterial({color:0x263a34,roughness:1});
const skinMat=new THREE.MeshStandardMaterial({color:0xc98f6c,roughness:1});
const torso=new THREE.Mesh(new THREE.CapsuleGeometry(.34,.62,4,7),bodyMat);torso.position.y=1.25;torso.castShadow=true;player.add(torso);
const head=new THREE.Mesh(new THREE.SphereGeometry(.27,8,6),skinMat);head.position.y=1.95;head.castShadow=true;player.add(head);
const pack=new THREE.Mesh(new THREE.BoxGeometry(.48,.65,.22),darkMat);pack.position.set(0,1.35,.32);player.add(pack);
// Bright chest marker makes the character's forward direction readable.
const directionMarker=new THREE.Mesh(new THREE.ConeGeometry(.13,.3,3),new THREE.MeshStandardMaterial({color:0xd7f58a,emissive:0x526b20,emissiveIntensity:.35,flatShading:true}));
directionMarker.rotation.x=-Math.PI/2;directionMarker.position.set(0,1.48,-.39);player.add(directionMarker);
// Articulated legs: hip, knee and foot pivots make slope-specific steps readable.
const legL=new THREE.Group(),legR=new THREE.Group();
const kneeL=new THREE.Group(),kneeR=new THREE.Group();
const footL=new THREE.Group(),footR=new THREE.Group();
const thighGeo=new THREE.CapsuleGeometry(.105,.25,3,6);
const shinGeo=new THREE.CapsuleGeometry(.09,.27,3,6);
const thighL=new THREE.Mesh(thighGeo,darkMat),thighR=thighL.clone();
const shinL=new THREE.Mesh(shinGeo,darkMat),shinR=shinL.clone();
const shoeGeo=new THREE.BoxGeometry(.19,.12,.34);
const shoeL=new THREE.Mesh(shoeGeo,new THREE.MeshStandardMaterial({color:0x343b3b,roughness:.95}));
const shoeR=shoeL.clone();
thighL.position.y=-.18;thighR.position.y=-.18;
shinL.position.y=-.16;shinR.position.y=-.16;
// The ankle pivot already sits at the end of the shin; keep the shoe centered on it.
shoeL.position.set(0,0,-.09);shoeR.position.copy(shoeL.position);
legL.position.set(-.18,.72,0);legR.position.set(.18,.72,0);
kneeL.position.y=-.36;kneeR.position.y=-.36;
footL.position.y=-.32;footR.position.y=-.32;
legL.add(thighL,kneeL);legR.add(thighR,kneeR);
kneeL.add(shinL,footL);kneeR.add(shinR,footR);
footL.add(shoeL);footR.add(shoeR);
player.add(legL,legR);

// Reusable world-space scratch vectors for terrain contact correction.
const soleWorld = new THREE.Vector3();
const footWorld = new THREE.Vector3();
const targetFootWorld = new THREE.Vector3();
const targetFootLocal = new THREE.Vector3();
function alignShoeToTerrain(
  foot: THREE.Group, shoe: THREE.Mesh, hip: THREE.Group, knee: THREE.Group,
): void {
  shoe.updateWorldMatrix(true, false);
  shoe.getWorldPosition(footWorld);
  const sampleStep = 0.28;
  const gx = (terrainHeight(footWorld.x + sampleStep, footWorld.z)
    - terrainHeight(footWorld.x - sampleStep, footWorld.z)) / (2 * sampleStep);
  const gz = (terrainHeight(footWorld.x, footWorld.z + sampleStep)
    - terrainHeight(footWorld.x, footWorld.z - sampleStep)) / (2 * sampleStep);
  const forwardX = -Math.sin(player.rotation.y);
  const forwardZ = -Math.cos(player.rotation.y);
  const rightX = Math.cos(player.rotation.y);
  const rightZ = -Math.sin(player.rotation.y);
  const desiredPitch = THREE.MathUtils.clamp(Math.atan(gx * forwardX + gz * forwardZ), -0.3, 0.3);
  const desiredRoll = THREE.MathUtils.clamp(Math.atan(gx * rightX + gz * rightZ), -0.24, 0.24);
  // Compensate for body tilt and leg swing so the sole follows the local slope.
  foot.rotation.x = -hip.rotation.x - knee.rotation.x + desiredPitch - player.rotation.x;
  foot.rotation.z = desiredRoll - player.rotation.z;
}

function keepShoeAboveTerrain(foot: THREE.Group, shoe: THREE.Mesh): void {
  // Rebuild from the neutral ankle offset each frame; otherwise yesterday's
  // correction would accumulate and leave the shoe hovering after a slope change.
  foot.position.y = -0.32;
  shoe.updateWorldMatrix(true, false);
  // The shoe box is 0.12 m tall; its local sole is at y = -0.06.
  soleWorld.set(0, -0.06, 0);
  shoe.localToWorld(soleWorld);
  const groundY = terrainHeight(soleWorld.x, soleWorld.z) + 0.018;
  const penetration = groundY - soleWorld.y;
  // Correct only terrain penetration. A raised swing foot remains raised.
  // Cap correction to avoid visibly stretching the leg on abrupt DEM changes.
  if (penetration <= 0.002) return;
  foot.getWorldPosition(footWorld);
  targetFootWorld.copy(footWorld);
  targetFootWorld.y += Math.min(penetration, 0.2);
  if (!foot.parent) return;
  foot.parent.updateWorldMatrix(true, false);
  targetFootLocal.copy(targetFootWorld);
  foot.parent.worldToLocal(targetFootLocal);
  foot.position.copy(targetFootLocal);
}

const armL=new THREE.Group(),armR=new THREE.Group();
const armMeshL=new THREE.Mesh(new THREE.CapsuleGeometry(.095,.42,3,6),bodyMat);
const armMeshR=armMeshL.clone();
armMeshL.position.y=-.23;armMeshR.position.y=-.23;
armL.position.set(-.43,1.55,0);armR.position.set(.43,1.55,0);
armL.add(armMeshL);armR.add(armMeshR);player.add(armL,armR);
player.position.set(0,terrainHeight(0,20),20);

// small rocks
const rockMat=new THREE.MeshStandardMaterial({color:0x777b70,roughness:1,flatShading:true});
for(let i=0;i<45;i++){const x=(Math.random()-.5)*100,z=(Math.random()-.5)*130;if(Math.abs(x)<7)continue;const r=new THREE.Mesh(new THREE.DodecahedronGeometry(.35+Math.random()*1.1,0),rockMat);r.position.set(x,terrainHeight(x,z)+.3,z);r.scale.y=.55;r.rotation.set(Math.random(),Math.random(),Math.random());r.castShadow=true;scene.add(r);groundAnchors.push({object:r,x,z,offset:.3});}

const keys=new Set<string>();
let active=false,paused=false,running=false;
const gearDefaults = gearStats();
stamina = gearDefaults.maxStamina;

let moveX=0,moveY=0,walkTime=0;
const clock=new THREE.Clock();
const cameraTarget=new THREE.Vector3();
const cameraDesired=new THREE.Vector3();
// Orbit camera: drag on the game view to rotate, and use the wheel to zoom.
let cameraYaw = 0;
let cameraPitch = 0.385;
let cameraDistance = 10.25;
let cameraManualUntil = 0;
let cameraPointer: number | null = null;
let cameraLastX = 0;
let cameraLastY = 0;
renderer.domElement.addEventListener('pointerdown', (event) => {
  if (!active || paused) return;
  // Touch browsers may report button differently; only reject non-primary mouse buttons.
  if (event.pointerType === 'mouse' && event.button !== 0) return;
  cameraPointer = event.pointerId;
  cameraLastX = event.clientX;
  cameraLastY = event.clientY;
  event.preventDefault();
  try { renderer.domElement.setPointerCapture(event.pointerId); } catch { /* global pointer listeners remain as fallback */ }
});
addEventListener('pointermove', (event) => {
  if (cameraPointer !== event.pointerId || !active || paused) return;
  const dx = event.clientX - cameraLastX;
  const dy = event.clientY - cameraLastY;
  cameraLastX = event.clientX;
  cameraLastY = event.clientY;
  cameraYaw -= dx * 0.008;
  cameraPitch = THREE.MathUtils.clamp(cameraPitch + dy * 0.006, 0.12, 1.15);
  cameraManualUntil = Date.now() + 1600;
});
function releaseCameraPointer(event: PointerEvent): void {
  if (cameraPointer === event.pointerId) cameraPointer = null;
}
addEventListener('pointerup', releaseCameraPointer);
addEventListener('pointercancel', releaseCameraPointer);
renderer.domElement.addEventListener('wheel', (event) => {
  if (!active || paused) return;
  event.preventDefault();
  cameraDistance = THREE.MathUtils.clamp(cameraDistance + event.deltaY * 0.012, 5.5, 17);
}, { passive: false });
const characterSelect=document.querySelector<HTMLSelectElement>('#character')!;
characterSelect.addEventListener('change',()=>{const colors=[0xd45a36,0x3276a1,0xb65a85,0x9670b7];bodyMat.color.setHex(colors[Number(characterSelect.value)]);});
document.querySelector<HTMLSelectElement>('#quality')!.addEventListener('change',(e)=>{const q=(e.target as HTMLSelectElement).value;renderer.setPixelRatio(Math.min(devicePixelRatio,q==='low'?1:q==='high'?2:1.5));sun.shadow.mapSize.set(q==='low'?512:q==='high'?2048:1024,q==='low'?512:q==='high'?2048:1024);});


const gpxInput = document.querySelector<HTMLInputElement>('#gpx-file')!;
const gpxStatus = document.querySelector<HTMLElement>('#gpx-status')!;
const gpxStats = document.querySelector<HTMLElement>('#gpx-stats')!;
const gpxProfile = document.querySelector<HTMLElement>('#gpx-profile')!;
const gpxImagery = document.querySelector<HTMLElement>('#gpx-imagery')!;
let imagerySearchGeneration = 0;
let imageryAbortController: AbortController | null = null;
let importedRoute: GPXRoute | null = null;
let routeLoadGeneration = 0;
let routeDemAbortController: AbortController | null = null;
let importedRouteMesh: THREE.Group | null = null;
let routeWorldPoints: THREE.Vector3[] = [];
let routeWorldCumulative: number[] = [];
let routeWorldSegmentStarts = new Set<number>([0]);
let routeProgressDistance = 0;
let routeProgressIndex = 0;
let routeCompleted = false;
let mapillaryFeatureGroup: THREE.Group | null = null;
let routeOffPath = false;

function renderImageryPhotos(photos: RouteImageryPhoto[], features: RouteMapFeature[]): void {
  gpxImagery.replaceChildren();
  const heading = document.createElement('strong');
  heading.textContent = `FOTO REFERENSI (${photos.length}) · OBJEK GEOSPASIAL (${features.length})`;
  gpxImagery.append(heading);

  if (!photos.length && !features.length) {
    const empty = document.createElement('p');
    empty.textContent = 'Belum ada foto atau objek Mapillary yang memiliki koordinat.';
    gpxImagery.append(empty);
    return;
  }

  for (const photo of photos.slice(0, 12)) {
    const card = document.createElement('article');
    card.className = 'imagery-photo';
    if (photo.thumbnailUrl) {
      const image = document.createElement('img');
      image.src = photo.thumbnailUrl;
      image.alt = `Foto referensi ${photo.provider}`;
      image.loading = 'lazy';
      image.referrerPolicy = 'no-referrer';
      card.append(image);
    }

    const details = document.createElement('div');
    const provider = document.createElement('b');
    provider.textContent = photo.provider === 'kartaview' ? 'KartaView' : 'Mapillary';
    const coordinates = document.createElement('span');
    coordinates.textContent = `${photo.latitude.toFixed(5)}, ${photo.longitude.toFixed(5)}`;
    const metadata = document.createElement('small');
    const fields = [
      photo.heading === null ? null : `Arah ${Math.round(photo.heading)}°`,
      photo.capturedAt,
      photo.sequenceId ? `Urutan ${photo.sequenceId}` : null,
      photo.width && photo.height ? `${photo.width}×${photo.height}` : null,
    ].filter((value): value is string => Boolean(value));
    metadata.textContent = fields.length ? fields.join(' · ') : 'Metadata tambahan tidak tersedia';
    details.append(provider, coordinates, metadata);
    if (photo.attribution) {
      const attribution = document.createElement('small');
      attribution.textContent = `Kontributor: ${photo.attribution}`;
      details.append(attribution);
    }
    card.append(details);
    gpxImagery.append(card);
  }

  if (features.length) {
    const featureHeading = document.createElement('strong');
    featureHeading.textContent = 'OBJEK DENGAN POSISI GEOGRAFIS';
    gpxImagery.append(featureHeading);
    for (const feature of features.slice(0, 16)) {
      const row = document.createElement('p');
      row.className = 'imagery-feature-row';
      row.textContent = `${feature.objectValue} · ${feature.latitude.toFixed(5)}, ${feature.longitude.toFixed(5)}`;
      gpxImagery.append(row);
    }
    if (features.length > 16) {
      const note = document.createElement('p');
      note.textContent = `Menampilkan 16 dari ${features.length} objek geospasial.`;
      gpxImagery.append(note);
    }
  }

  if (photos.length > 12) {
    const note = document.createElement('p');
    note.textContent = `Menampilkan 12 dari ${photos.length} foto kandidat. Foto belum diverifikasi sebagai objek rute.`;
    gpxImagery.append(note);
  }
}

function renderGpxProfile(route: GPXRoute): void {
  if (route.minElevationM === null || route.maxElevationM === null) {
    gpxProfile.innerHTML = '<span>File ini tidak menyertakan data elevasi.</span>';
    return;
  }
  const values = route.points.flatMap((point) => point.ele === null ? [] : [point.ele]);
  const min = route.minElevationM;
  const range = Math.max(1, route.maxElevationM - min);
  const sampled = values.filter((_, index) => index % Math.max(1, Math.ceil(values.length / 90)) === 0);
  const points = sampled.map((value, index) => {
    const x = sampled.length < 2 ? 0 : index / (sampled.length - 1) * 300;
    const y = 54 - ((value - min) / range) * 44;
    return `${x.toFixed(1)},${y.toFixed(1)}`;
  }).join(' ');
  gpxProfile.innerHTML = `<svg viewBox="0 0 300 60" role="img" aria-label="Profil elevasi GPX"><polyline points="${points}" fill="none" stroke="#c0df8c" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/></svg><small>${Math.round(min)} m — ${Math.round(route.maxElevationM)} m</small>`;
}

let OSM_CHUNK_SIZE = 48;
const OSM_KEEP_RADIUS = 1;
const osmChunkCache = new Map<string, import('./osm').OsmData>();
const activeOsmChunks = new Map<string, THREE.Group>();
const activeOsmChunkData = new Map<string, import('./osm').OsmData>();
// Prefetch bounded map chunks along the imported GPX corridor; render only nearby chunks.
const osmRouteChunkKeys = new Set<string>();
let osmChunkQueue: { x: number; z: number; key: string }[] = [];
let osmChunkBusy = false;
let osmChunkAbortController: AbortController | null = null;
let lastOsmChunkPlayerX = Number.NaN;
let lastOsmChunkPlayerZ = Number.NaN;
let osmChunkGeneration = 0;

function disposeOsmGroup(group: THREE.Group): void {
  scene.remove(group);
  group.traverse((object) => {
    if (object instanceof THREE.Mesh || object instanceof THREE.Line) {
      object.geometry.dispose();
      const materials = Array.isArray(object.material) ? object.material : [object.material];
      materials.forEach((material) => material.dispose());
    }
  });
}

function rebuildActiveOsmChunkGroups(): void {
  for (const group of activeOsmChunks.values()) disposeOsmGroup(group);
  activeOsmChunks.clear();
  const seen = {
    ways: collectRelationMemberWayIds([...activeOsmChunkData.values()]),
    nodes: new Set<number>(),
    areas: new Set<number>(),
  };
  const keys = [...activeOsmChunkData.keys()].sort((a, b) => {
    const [ax, az] = a.split(':').map(Number);
    const [bx, bz] = b.split(':').map(Number);
    return az - bz || ax - bx;
  });
  for (const key of keys) {
    const data = activeOsmChunkData.get(key);
    if (!data) continue;
    const group = renderOsmChunk(data, seen);
    activeOsmChunks.set(key, group);
    scene.add(group);
  }
}

function clearMapillaryFeatureMarkers(): void {
  if (!mapillaryFeatureGroup) return;
  disposeOsmGroup(mapillaryFeatureGroup);
  mapillaryFeatureGroup = null;
}

function renderMapillaryFeatureMarkers(features: RouteMapFeature[]): void {
  clearMapillaryFeatureMarkers();
  const group = new THREE.Group();
  const poleMaterial = new THREE.MeshStandardMaterial({ color: 0x75634a, roughness: 0.9 });
  const signMaterial = new THREE.MeshStandardMaterial({ color: 0xc6d2a0, roughness: 0.82 });
  const metalMaterial = new THREE.MeshStandardMaterial({ color: 0x777f7b, roughness: 0.72, metalness: 0.18 });
  const benchMaterial = new THREE.MeshStandardMaterial({ color: 0x806747, roughness: 0.9 });

  for (const feature of features) {
    const value = feature.objectValue.toLowerCase();
    const x = (feature.longitude - routeCenterLon) * 111320 *
      longitudeScaleFactor(routeCenterLat) * worldScale;
    const z = -(feature.latitude - routeCenterLat) * 111320 * worldScale;
    const y = terrainHeight(x, z);
    const item = new THREE.Group();
    item.position.set(x, y, z);

    if (feature.objectType === 'traffic_sign' || value.includes('signage--information') ||
        value.includes('signage--advertisement') || value.includes('guide')) {
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.065, 1.65, 6), poleMaterial);
      pole.position.y = 0.82;
      const board = new THREE.Mesh(new THREE.BoxGeometry(0.78, 0.48, 0.1), signMaterial);
      board.position.y = 1.48;
      item.add(pole, board);
    } else if (value.includes('bench')) {
      const seat = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.1, 0.34), benchMaterial);
      seat.position.y = 0.52;
      const back = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.42, 0.09), benchMaterial);
      back.position.set(0, 0.78, 0.13);
      const legs = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.48, 0.08), metalMaterial);
      const leg2 = legs.clone();
      legs.position.set(-0.4, 0.25, 0);
      leg2.position.set(0.4, 0.25, 0);
      item.add(seat, back, legs, leg2);
    } else if (value.includes('hydrant')) {
      const base = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.2, 0.58, 8), new THREE.MeshStandardMaterial({ color: 0xb34b3c, roughness: 0.8 }));
      base.position.y = 0.29;
      const cap = new THREE.Mesh(new THREE.SphereGeometry(0.15, 8, 6), base.material);
      cap.position.y = 0.62;
      item.add(base, cap);
    } else if (value.includes('pole') || value.includes('street-light') || value.includes('street_light')) {
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.085, 3.1, 7), metalMaterial);
      pole.position.y = 1.55;
      item.add(pole);
      if (value.includes('street-light') || value.includes('street_light')) {
        const arm = new THREE.Mesh(new THREE.BoxGeometry(0.75, 0.07, 0.07), metalMaterial);
        arm.position.set(0.32, 2.95, 0);
        item.add(arm);
      }
    } else if (value.includes('temporary-barrier') || value.includes('traffic-cone')) {
      const barrier = new THREE.Mesh(new THREE.BoxGeometry(1.25, 0.72, 0.16), signMaterial);
      barrier.position.y = 0.36;
      item.add(barrier);
    } else {
      continue;
    }
    item.userData.mapillaryFeatureId = feature.id;
    item.userData.mapillaryObjectValue = feature.objectValue;
    item.traverse((object) => {
      if (object instanceof THREE.Mesh) object.castShadow = true;
    });
    group.add(item);
  }

  scene.add(group);
  mapillaryFeatureGroup = group;
}

function clearOsmFeatures(): void {
  osmChunkGeneration += 1;
  osmChunkAbortController?.abort();
  osmChunkAbortController = null;
  osmChunkQueue = [];
  for (const group of activeOsmChunks.values()) disposeOsmGroup(group);
  activeOsmChunks.clear();
  activeOsmChunkData.clear();
  osmChunkCache.clear();
  osmRouteChunkKeys.clear();
  lastOsmChunkPlayerX = Number.NaN;
  lastOsmChunkPlayerZ = Number.NaN;
}

function prepareOsmRoutePrefetch(route: GPXRoute): void {
  osmRouteChunkKeys.clear();
  const addAt = (x: number, z: number) => {
    const cx = Math.floor(x / OSM_CHUNK_SIZE);
    const cz = Math.floor(z / OSM_CHUNK_SIZE);
    osmRouteChunkKeys.add(`${cx}:${cz}`);
  };
  const cosLat = Math.cos(routeCenterLat * Math.PI / 180);
  const worldPoints = route.points.map((point) => ({
    x: (point.lon - routeCenterLon) * 111320 * cosLat * worldScale,
    z: -(point.lat - routeCenterLat) * 111320 * worldScale,
  }));
  const step = OSM_CHUNK_SIZE * 0.45;
  const segmentStarts = new Set(route.segmentStartIndices);
  for (let i = 0; i < worldPoints.length; i += 1) {
    addAt(worldPoints[i].x, worldPoints[i].z);
    // GPX files can contain separate tracks or disconnected segments.
    // Never prefetch the artificial straight line between those segments.
    if (i === 0 || segmentStarts.has(i)) continue;
    const a = worldPoints[i - 1], b = worldPoints[i];
    const length = Math.hypot(b.x - a.x, b.z - a.z);
    const samples = Math.max(1, Math.ceil(length / step));
    for (let j = 1; j < samples; j += 1) {
      const t = j / samples;
      addAt(a.x + (b.x - a.x) * t, a.z + (b.z - a.z) * t);
    }
  }
  // Keep route coverage distributed along the whole GPX, not just near its origin.
  if (osmRouteChunkKeys.size > 48) {
    const ordered = [...osmRouteChunkKeys];
    const sampled = Array.from({ length: 48 }, (_, index) =>
      ordered[Math.round(index * (ordered.length - 1) / 47)],
    );
    osmRouteChunkKeys.clear();
    sampled.forEach((key) => osmRouteChunkKeys.add(key));
  }
}

function worldToGeo(x: number, z: number): { lat: number; lon: number } {
  return {
    lat: routeCenterLat - z / (111320 * worldScale),
    lon: routeCenterLon + x / (111320 * Math.cos(routeCenterLat * Math.PI / 180) * worldScale),
  };
}

function geoPointInRing(point: { lat: number; lon: number }, ring: { lat: number; lon: number }[]): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i, i += 1) {
    const a = ring[i], b = ring[j];
    const crosses = (a.lat > point.lat) !== (b.lat > point.lat)
      && point.lon < ((b.lon - a.lon) * (point.lat - a.lat)) / (b.lat - a.lat) + a.lon;
    if (crosses) inside = !inside;
  }
  return inside;
}

function renderOsmChunk(
  data: import('./osm').OsmData,
  seen: { ways: Set<number>; nodes: Set<number>; areas: Set<number> },
): THREE.Group {
  const relationMemberWayIds = new Set((data.areas ?? []).flatMap((area) => area.memberWayIds ?? []));
  const group = new THREE.Group();
  const hedgeMaterial = new THREE.MeshStandardMaterial({ color: 0x385b3b, roughness: 1, flatShading: true });
  const ditchMaterial = new THREE.MeshStandardMaterial({ color: 0x514d40, roughness: 1, flatShading: true });
  const concreteMaterial = new THREE.MeshStandardMaterial({ color: 0x96958d, roughness: 0.95, flatShading: true });
  const timberMaterial = new THREE.MeshStandardMaterial({ color: 0x62513e, roughness: 0.9, flatShading: true });
  const metalMaterial = new THREE.MeshStandardMaterial({ color: 0x656b68, roughness: 0.82, metalness: 0.18 });
  const gateBeamMaterial = new THREE.MeshStandardMaterial({ color: 0xd0bd91, roughness: 0.8, flatShading: true });
  const waterwayMaterial = new THREE.MeshStandardMaterial({ color: 0x4b9fb7, roughness: 0.28, metalness: 0.05, transparent: true, opacity: 0.88, side: THREE.DoubleSide });
  const markerBoardMaterial = new THREE.MeshStandardMaterial({ color: 0x9b8158, roughness: 0.85, flatShading: true });
  const markerPaintMaterial = new THREE.MeshStandardMaterial({ color: 0xc4d18a, roughness: 0.85, flatShading: true });
  const addNodeBox = (x: number, y: number, z: number, width: number, height: number, depth: number, material: THREE.Material) => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(width, height, depth), material);
    mesh.position.set(x, y, z);
    group.add(mesh);
    return mesh;
  };
  const addNodeCylinder = (x: number, y: number, z: number, radius: number, height: number, material: THREE.Material) => {
    const mesh = new THREE.Mesh(new THREE.CylinderGeometry(radius * 0.88, radius, height, 7), material);
    mesh.position.set(x, y, z);
    group.add(mesh);
    return mesh;
  };
  const addTerrainAlignedSegments = (
    a: { x: number; z: number }, b: { x: number; z: number },
    height: number, depth: number, material: THREE.Material, surfaceOffset: number,
  ) => {
    const dx = b.x - a.x, dz = b.z - a.z;
    const horizontalLength = Math.hypot(dx, dz);
    if (horizontalLength < 0.2) return;
    // Shorter pieces reduce terrain mismatch on steep or uneven trail sections.
    const count = Math.max(1, Math.ceil(horizontalLength / 1.5));
    for (let index = 0; index < count; index += 1) {
      const t0 = index / count, t1 = (index + 1) / count;
      const x0 = a.x + dx * t0, z0 = a.z + dz * t0;
      const x1 = a.x + dx * t1, z1 = a.z + dz * t1;
      const y0 = terrainHeight(x0, z0) + surfaceOffset;
      const y1 = terrainHeight(x1, z1) + surfaceOffset;
      const start = new THREE.Vector3(x0, y0, z0);
      const end = new THREE.Vector3(x1, y1, z1);
      const direction = end.clone().sub(start);
      const segmentLength = direction.length();
      if (segmentLength < 0.15) continue;
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(segmentLength + 0.025, height, depth), material);
      mesh.position.copy(start).add(end).multiplyScalar(0.5);
      mesh.quaternion.setFromUnitVectors(new THREE.Vector3(1, 0, 0), direction.normalize());
      group.add(mesh);
    }
  };
  const toWorld = (point: { lat: number; lon: number }) => ({
    x: (point.lon - routeCenterLon) * 111320 * Math.cos(routeCenterLat * Math.PI / 180) * worldScale,
    z: -(point.lat - routeCenterLat) * 111320 * worldScale,
  });
  for (const way of data.ways) {
    if (seen.ways.has(way.id)) continue;
    seen.ways.add(way.id);
    const tags = way.tags;
    const isClosed = way.geometry.length > 3 &&
      way.geometry[0].lat === way.geometry[way.geometry.length - 1].lat &&
      way.geometry[0].lon === way.geometry[way.geometry.length - 1].lon;
    const points = way.geometry.map(toWorld);
    const isWater = Boolean(tags.waterway) || tags.natural === 'water' || tags.water === 'lake';
    const isPath = Boolean(tags.highway);
    const isGreen = tags.natural === 'wood' || tags.natural === 'scrub' ||
      tags.natural === 'heath' || tags.landuse === 'forest' ||
      tags.landuse === 'grass' || tags.landuse === 'meadow' || tags.landuse === 'orchard';
    const isBuilding = Boolean(tags.building);
    const isBarrierLine = ['fence', 'wall', 'handrail', 'guard_rail', 'retaining_wall', 'chain', 'cable_barrier', 'barrier_board', 'hedge', 'ditch', 'jersey_barrier', 'log', 'rope', 'gate', 'lift_gate', 'swing_gate', 'bar', 'entrance', 'cycle_barrier', 'motorcycle_barrier', 'cattle_grid'].includes(tags.barrier ?? '');
    if (isClosed && (isGreen || isBuilding || isWater) && !relationMemberWayIds.has(way.id)) {
      const shape = new THREE.Shape();
      shape.moveTo(points[0].x, -points[0].z);
      for (let i = 1; i < points.length; i += 1) shape.lineTo(points[i].x, -points[i].z);
      shape.closePath();
      const geometry = new THREE.ShapeGeometry(shape);
      geometry.rotateX(-Math.PI / 2);
      conformGeometryToTerrain(geometry, terrainHeight, isBuilding ? 0.16 : 0.04);
      const material = new THREE.MeshStandardMaterial({
        color: isWater ? 0x4b9fb7 : isBuilding ? 0x8b8272 : tags.natural === 'wood' || tags.landuse === 'forest' ? 0x35583e : 0x617b4c,
        roughness: 1, transparent: true, opacity: isBuilding ? 0.9 : 0.62, side: THREE.DoubleSide,
      });
      const mesh = new THREE.Mesh(geometry, material);
      mesh.position.y = 0;
      group.add(mesh);
    } else if (points.length >= 2 && (tags.barrier === 'hedge' || tags.barrier === 'ditch')) {
      const hedge = tags.barrier === 'hedge';
      for (let i = 0; i < points.length - 1; i += 1) {
        addTerrainAlignedSegments(
          points[i], points[i + 1],
          hedge ? 1.15 : 0.10, hedge ? 0.8 : 0.55,
          hedge ? hedgeMaterial : ditchMaterial,
          hedge ? 0.58 : -0.045,
        );
      }
    } else if (points.length >= 2 && tags.barrier === 'log') {
      for (let i = 0; i < points.length - 1; i += 1) {
        addTerrainAlignedSegments(points[i], points[i + 1], 0.24, 0.24, timberMaterial, 0.12);
      }
    } else if (points.length >= 2 && ['gate', 'lift_gate', 'swing_gate', 'bar', 'entrance', 'cycle_barrier', 'motorcycle_barrier', 'cattle_grid'].includes(tags.barrier ?? '')) {
      // Linear gate features are often mapped as ways rather than single nodes.
      // Render end posts and a beam along the mapped geometry instead of dropping them.
      const isEntrance = tags.barrier === 'entrance';
      const isLowBarrier = tags.barrier === 'cycle_barrier' || tags.barrier === 'motorcycle_barrier' || tags.barrier === 'cattle_grid';
      for (const endpoint of [points[0], points[points.length - 1]]) {
        const postHeight = isLowBarrier ? 0.78 : 1.25;
        const post = new THREE.Mesh(new THREE.BoxGeometry(0.14, postHeight, 0.14), metalMaterial);
        post.position.set(endpoint.x, terrainHeight(endpoint.x, endpoint.z) + postHeight / 2, endpoint.z);
        group.add(post);
      }
      if (!isEntrance) {
        const beamHeight = isLowBarrier ? 0.58 : 1.02;
        for (let i = 0; i < points.length - 1; i += 1) {
          addTerrainAlignedSegments(points[i], points[i + 1], 0.13, 0.13,
            tags.barrier === 'lift_gate' || tags.barrier === 'bar' ? gateBeamMaterial : metalMaterial,
            beamHeight);
        }
      }
    } else if (points.length >= 2 && isBarrierLine) {
      const isConcreteBarrier = tags.barrier === 'jersey_barrier';
      const isRopeBarrier = tags.barrier === 'rope';
      const vertices: THREE.Vector3[] = [];
      if (isRopeBarrier) {
        for (let i = 0; i < points.length - 1; i += 1) {
          const a = points[i], b = points[i + 1];
          for (let step = 0; step <= 6; step += 1) {
            const t = step / 6;
            const x = a.x + (b.x - a.x) * t;
            const z = a.z + (b.z - a.z) * t;
            const sag = Math.sin(t * Math.PI) * 0.16;
            vertices.push(new THREE.Vector3(x, terrainHeight(x, z) + 0.62 - sag, z));
          }
        }
      } else {
        vertices.push(...points.map((point) => new THREE.Vector3(
          point.x, terrainHeight(point.x, point.z) + (isConcreteBarrier ? 0.42 : 0.62), point.z,
        )));
      }
      const geometry = new THREE.BufferGeometry().setFromPoints(vertices);
      group.add(new THREE.Line(geometry, new THREE.LineBasicMaterial({ color: isConcreteBarrier ? 0xaaa69a : 0x786b59, transparent: true, opacity: 0.95 })));
      if (isConcreteBarrier) {
        for (let i = 0; i < points.length - 1; i += 1) {
          addTerrainAlignedSegments(points[i], points[i + 1], 0.85, 0.55, concreteMaterial, 0.42);
        }
      } else if (tags.barrier === 'fence' || tags.barrier === 'guard_rail' || tags.barrier === 'handrail' || tags.barrier === 'rope') {
        for (let i = 0; i < points.length - 1; i += 1) {
          const a = points[i], b = points[i + 1];
          const length = Math.hypot(b.x - a.x, b.z - a.z);
          const count = Math.max(1, Math.ceil(length / 3));
          for (let j = 0; j <= count; j += 1) {
            const t = j / count, x = a.x + (b.x - a.x) * t, z = a.z + (b.z - a.z) * t;
            const postHeight = tags.barrier === 'rope' ? 0.78 : 1.15;
            const post = new THREE.Mesh(new THREE.BoxGeometry(0.11, postHeight, 0.11), timberMaterial);
            post.position.set(x, terrainHeight(x, z) + postHeight / 2, z);
            group.add(post);
          }
        }
      }
    } else if (points.length >= 2 && Boolean(tags.waterway)) {
      // Render mapped rivers and streams as terrain-following water strips, not hairline strokes.
      const mappedWidth = Number.parseFloat(tags.width ?? '');
      const defaultWidth = tags.waterway === 'river' ? 3.5 : tags.waterway === 'stream' ? 1.1 : 0.65;
      const waterWidth = Number.isFinite(mappedWidth) && mappedWidth > 0
        ? THREE.MathUtils.clamp(mappedWidth, 0.45, 14)
        : defaultWidth;
      for (let i = 0; i < points.length - 1; i += 1) {
        const a = points[i], b = points[i + 1];
        const dx = b.x - a.x, dz = b.z - a.z;
        const length = Math.hypot(dx, dz);
        if (length < 0.2) continue;
        const mesh = new THREE.Mesh(new THREE.BoxGeometry(length + 0.08, 0.045, waterWidth), waterwayMaterial);
        mesh.position.set((a.x + b.x) / 2, terrainHeight((a.x + b.x) / 2, (a.z + b.z) / 2) + 0.12, (a.z + b.z) / 2);
        mesh.rotation.y = -Math.atan2(dz, dx);
        group.add(mesh);
      }
    } else if (points.length >= 2 && (isWater || isPath)) {
      const vertices = points.map((point) => new THREE.Vector3(
        point.x, terrainHeight(point.x, point.z) + (isWater ? 0.24 : 0.19), point.z,
      ));
      const geometry = new THREE.BufferGeometry().setFromPoints(vertices);
      const color = isWater ? 0x4b9fb7 : tags.highway === 'path' || tags.highway === 'track' ? 0xb59b70 : 0x77766d;
      group.add(new THREE.Line(geometry, new THREE.LineBasicMaterial({
        color, transparent: true, opacity: isWater ? 0.92 : 0.8,
      })));
    }
  }
  for (const area of data.areas ?? []) {
    if (seen.areas.has(area.id)) continue;
    seen.areas.add(area.id);
    const tags = area.tags;
    const isWaterArea = tags.natural === 'water' || tags.water === 'lake';
    const isGreenArea = tags.natural === 'wood' || tags.natural === 'scrub' || tags.natural === 'heath' ||
      tags.landuse === 'forest' || tags.landuse === 'grass' || tags.landuse === 'meadow' || tags.landuse === 'orchard';
    const isBuildingArea = Boolean(tags.building);
    if (!isWaterArea && !isGreenArea && !isBuildingArea) continue;
    for (const outerRing of area.outer) {
      const outerPoints = outerRing.map(toWorld);
      if (outerPoints.length < 4) continue;
      const shape = new THREE.Shape();
      shape.moveTo(outerPoints[0].x, -outerPoints[0].z);
      for (let i = 1; i < outerPoints.length; i += 1) shape.lineTo(outerPoints[i].x, -outerPoints[i].z);
      shape.closePath();
      // A multipolygon may contain several outer islands. Attach each hole
      // only to the outer ring that contains it, not to every island.
      for (const innerRing of area.inner) {
        const probe = innerRing[0];
        if (!probe || !geoPointInRing(probe, outerRing)) continue;
        const holePoints = innerRing.map(toWorld);
        if (holePoints.length < 4) continue;
        const hole = new THREE.Path();
        hole.moveTo(holePoints[0].x, -holePoints[0].z);
        for (let i = 1; i < holePoints.length; i += 1) hole.lineTo(holePoints[i].x, -holePoints[i].z);
        hole.closePath();
        shape.holes.push(hole);
      }
      const geometry = new THREE.ShapeGeometry(shape);
      geometry.rotateX(-Math.PI / 2);
      conformGeometryToTerrain(geometry, terrainHeight, isBuildingArea ? 0.16 : 0.04);
      const material = new THREE.MeshStandardMaterial({
        color: isWaterArea ? 0x4b9fb7 : isBuildingArea ? 0x8b8272 : 0x426344,
        roughness: isWaterArea ? 0.3 : 1, transparent: true,
        opacity: isBuildingArea ? 0.9 : isWaterArea ? 0.82 : 0.62, side: THREE.DoubleSide,
      });
      const mesh = new THREE.Mesh(geometry, material);
      mesh.position.y = 0;
      group.add(mesh);
    }
  }
  for (const node of data.nodes) {
    if (seen.nodes.has(node.id)) continue;
    seen.nodes.add(node.id);
    const point = toWorld(node);
    const y = terrainHeight(point.x, point.z);
    const tags = node.tags;
    const barrier = tags.barrier ?? '';
    const info = tags.information ?? '';
    const isGuide = info === 'guidepost' || info === 'post' || tags.tourism === 'information';
    if (barrier === 'bollard') {
      addNodeCylinder(point.x, y + 0.48, point.z, 0.16, 0.96, metalMaterial);
    } else if (barrier === 'block') {
      addNodeBox(point.x, y + 0.32, point.z, 0.75, 0.64, 0.65, concreteMaterial);
    } else if (barrier === 'jersey_barrier') {
      addNodeBox(point.x, y + 0.42, point.z, 1.8, 0.84, 0.62, concreteMaterial);
    } else if (barrier === 'stile') {
      // A simple step-over stile: paired side rails and visible climbing rungs.
      for (const side of [-0.38, 0.38]) {
        addNodeBox(point.x + side, y + 0.48, point.z, 0.10, 0.96, 0.10, timberMaterial);
      }
      for (let step = 0; step < 3; step += 1) {
        addNodeBox(point.x, y + 0.24 + step * 0.28, point.z, 0.92, 0.10, 0.14, timberMaterial);
      }
    } else if (barrier === 'kissing_gate') {
      // Three rails form a compact swing-through enclosure; exact hinge direction is not mapped.
      addNodeBox(point.x - 0.55, y + 0.58, point.z, 0.10, 1.16, 0.10, metalMaterial);
      addNodeBox(point.x + 0.55, y + 0.58, point.z, 0.10, 1.16, 0.10, metalMaterial);
      addNodeBox(point.x, y + 0.58, point.z - 0.48, 1.0, 1.16, 0.08, metalMaterial);
      addNodeBox(point.x, y + 0.58, point.z + 0.48, 1.0, 1.16, 0.08, metalMaterial);
    } else if (barrier === 'turnstile') {
      addNodeCylinder(point.x, y + 0.62, point.z, 0.10, 1.24, metalMaterial);
      const armA = addNodeBox(point.x, y + 0.92, point.z, 1.05, 0.08, 0.08, metalMaterial);
      const armB = addNodeBox(point.x, y + 0.42, point.z, 0.08, 0.08, 1.05, metalMaterial);
      armB.rotation.y = Math.PI / 2;
    } else if (barrier === 'bar' || barrier === 'gate' || barrier === 'lift_gate' || barrier === 'swing_gate' || barrier === 'entrance' || barrier === 'cycle_barrier' || barrier === 'motorcycle_barrier') {
      const isEntrance = barrier === 'entrance';
      const isCycleBarrier = barrier === 'cycle_barrier' || barrier === 'motorcycle_barrier';
      const postHeight = isEntrance ? 1.0 : isCycleBarrier ? 0.95 : 1.35;
      addNodeBox(point.x - 1.25, y + postHeight / 2, point.z, 0.16, postHeight, 0.16, timberMaterial);
      addNodeBox(point.x + 1.25, y + postHeight / 2, point.z, 0.16, postHeight, 0.16, timberMaterial);
      if (!isEntrance) {
        const beamHeight = isCycleBarrier ? 0.62 : 1.12;
        const beam = addNodeBox(point.x, y + beamHeight, point.z, isCycleBarrier ? 1.8 : 2.5, 0.13, 0.13,
          barrier === 'lift_gate' || barrier === 'bar' ? gateBeamMaterial : timberMaterial);
        if (barrier === 'lift_gate' || barrier === 'bar') {
          for (let stripe = -1; stripe <= 1; stripe += 2) {
            addNodeBox(point.x + stripe * 0.48, y + 1.12, point.z - 0.075, 0.24, 0.14, 0.025, markerPaintMaterial);
          }
        }
      }
    } else if (isGuide || info === 'board' || info === 'map' || info === 'route_marker' || info === 'trail_blaze') {
      addNodeCylinder(point.x, y + 0.88, point.z, 0.055, 1.75, timberMaterial);
      addNodeBox(point.x, y + 1.55, point.z, info === 'board' || info === 'map' ? 1.05 : 0.8, 0.52, 0.09,
        info === 'route_marker' || info === 'trail_blaze' ? markerPaintMaterial : markerBoardMaterial);
    } else if (tags.amenity === 'bench') {
      const seat = new THREE.Mesh(new THREE.BoxGeometry(1.35, 0.12, 0.42), new THREE.MeshStandardMaterial({ color: 0x806747, roughness: 0.9 }));
      seat.position.set(point.x, y + 0.48, point.z);
      const back = new THREE.Mesh(new THREE.BoxGeometry(1.35, 0.48, 0.1), new THREE.MeshStandardMaterial({ color: 0x806747, roughness: 0.9 }));
      back.position.set(point.x, y + 0.76, point.z + 0.16);
      group.add(seat, back);
    } else if (tags.emergency === 'fire_hydrant') {
      const hydrant = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.22, 0.72, 8), new THREE.MeshStandardMaterial({ color: 0xb83d32, roughness: 0.78 }));
      hydrant.position.set(point.x, y + 0.36, point.z);
      group.add(hydrant);
    } else if (tags.man_made === 'street_lamp' || tags.highway === 'street_lamp' || tags.man_made === 'utility_pole' || tags.power === 'pole') {
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.085, 4.2, 7), new THREE.MeshStandardMaterial({ color: 0x686d68, roughness: 0.8, metalness: 0.15 }));
      pole.position.set(point.x, y + 2.1, point.z);
      group.add(pole);
      if (tags.man_made === 'street_lamp' || tags.highway === 'street_lamp') {
        const arm = new THREE.Mesh(new THREE.BoxGeometry(0.75, 0.07, 0.07), new THREE.MeshStandardMaterial({ color: 0x686d68, roughness: 0.8 }));
        arm.position.set(point.x + 0.28, y + 4.05, point.z);
        group.add(arm);
      }
    }
  }
  return group;
}

async function pumpOsmChunkQueue(generation: number): Promise<void> {
  if (osmChunkBusy) return;
  osmChunkBusy = true;
  const controller = new AbortController();
  osmChunkAbortController = controller;
  try {
    while (osmChunkQueue.length && generation === osmChunkGeneration) {
      const chunk = osmChunkQueue.shift()!;
      if (activeOsmChunks.has(chunk.key)) continue;
      let osmData = getOsmCacheEntry(osmChunkCache, chunk.key);
      if (!osmData) {
        const min = worldToGeo(chunk.x * OSM_CHUNK_SIZE, chunk.z * OSM_CHUNK_SIZE);
        const max = worldToGeo((chunk.x + 1) * OSM_CHUNK_SIZE, (chunk.z + 1) * OSM_CHUNK_SIZE);
        const south = Math.min(min.lat, max.lat), north = Math.max(min.lat, max.lat);
        const west = Math.min(min.lon, max.lon), east = Math.max(min.lon, max.lon);
        try {
          osmData = await fetchOsmWays(south, west, north, east, controller.signal);
          if (generation !== osmChunkGeneration) break;
          setOsmCacheEntry(osmChunkCache, chunk.key, osmData);
        } catch {
          continue;
        }
      }
      if (generation !== osmChunkGeneration) break;
      const playerChunkX = Math.floor(player.position.x / OSM_CHUNK_SIZE);
      const playerChunkZ = Math.floor(player.position.z / OSM_CHUNK_SIZE);
      if (Math.abs(chunk.x - playerChunkX) > OSM_KEEP_RADIUS ||
          Math.abs(chunk.z - playerChunkZ) > OSM_KEEP_RADIUS) continue;
      activeOsmChunkData.set(chunk.key, osmData);
      rebuildActiveOsmChunkGroups();
    }
  } finally {
    if (osmChunkAbortController === controller) osmChunkAbortController = null;
    osmChunkBusy = false;
    if (osmChunkQueue.length) void pumpOsmChunkQueue(osmChunkGeneration);
  }
}

function updateOsmChunks(force = false): void {
  if (!importedRoute) return;
  const moved = Math.hypot(player.position.x - lastOsmChunkPlayerX, player.position.z - lastOsmChunkPlayerZ);
  if (!force && moved < Math.max(0.1, OSM_CHUNK_SIZE * 0.2)) return;
  lastOsmChunkPlayerX = player.position.x;
  lastOsmChunkPlayerZ = player.position.z;
  const cx = Math.floor(player.position.x / OSM_CHUNK_SIZE);
  const cz = Math.floor(player.position.z / OSM_CHUNK_SIZE);
  const wanted: { x: number; z: number; key: string }[] = [];
  for (let dz = -OSM_KEEP_RADIUS; dz <= OSM_KEEP_RADIUS; dz += 1) {
    for (let dx = -OSM_KEEP_RADIUS; dx <= OSM_KEEP_RADIUS; dx += 1) {
      const x = cx + dx, z = cz + dz;
      wanted.push({ x, z, key: `${x}:${z}` });
    }
  }
  const wantedKeys = new Set(wanted.map((chunk) => chunk.key));
  osmChunkQueue = osmChunkQueue.filter((chunk) => wantedKeys.has(chunk.key) || osmRouteChunkKeys.has(chunk.key));
  let removedActiveChunk = false;
  for (const key of activeOsmChunkData.keys()) {
    if (!wantedKeys.has(key)) {
      activeOsmChunkData.delete(key);
      removedActiveChunk = true;
    }
  }
  if (removedActiveChunk) rebuildActiveOsmChunkGroups();
  const queued = new Set(osmChunkQueue.map((chunk) => chunk.key));
  const missing = wanted.filter((chunk) => !activeOsmChunks.has(chunk.key) && !queued.has(chunk.key));
  const routeMissing = [...osmRouteChunkKeys]
    .filter((key) => !osmChunkCache.has(key) && !activeOsmChunks.has(key) && !queued.has(key))
    .map((key) => {
      const [x, z] = key.split(':').map(Number);
      return { x, z, key };
    });
  const pending = [...missing, ...routeMissing];
  pending.sort((a, b) => Math.hypot(a.x - cx, a.z - cz) - Math.hypot(b.x - cx, b.z - cz));
  osmChunkQueue.push(...pending);
  void pumpOsmChunkQueue(osmChunkGeneration);
}

function showGpxRoute(route: GPXRoute): void {
  if (importedRouteMesh) {
    scene.remove(importedRouteMesh);
    importedRouteMesh.traverse((object) => {
      if (object instanceof THREE.Mesh) object.geometry.dispose();
    });
    const materials = new Set<THREE.Material>();
    importedRouteMesh.traverse((object) => {
      if (object instanceof THREE.Mesh) {
        const list = Array.isArray(object.material) ? object.material : [object.material];
        list.forEach((material) => materials.add(material));
      }
    });
    materials.forEach((material) => material.dispose());
  }

  const centerLat = routeCenterLat;
  const centerLon = routeCenterLon;
  const cosLat = longitudeScaleFactor(centerLat);
  const projected = route.points.map((point) => ({
    x: (point.lon - centerLon) * 111320 * cosLat,
    z: -(point.lat - centerLat) * 111320,
  }));
  const scale = worldScale;
  const stride = Math.max(1, Math.ceil(projected.length / 2500));
  const segmentStarts = new Set(route.segmentStartIndices);
  const selectedIndices = projected
    .map((_, index) => index)
    .filter((index) => index % stride === 0
      || index === projected.length - 1
      || segmentStarts.has(index));
  const routeGroup = new THREE.Group();
  const routeMaterial = new THREE.MeshStandardMaterial({
    color: 0xe7d66e, emissive: 0x574718, roughness: 0.75,
  });
  const selectedSegments: number[][] = [];
  let currentSegment: number[] = [];
  for (const originalIndex of selectedIndices) {
    if (segmentStarts.has(originalIndex) && currentSegment.length) {
      selectedSegments.push(currentSegment);
      currentSegment = [];
    }
    currentSegment.push(originalIndex);
  }
  if (currentSegment.length) selectedSegments.push(currentSegment);

  for (const indices of selectedSegments) {
    if (indices.length < 2) continue;
    const routePoints = indices.map((index) => {
      const point = projected[index];
      const x = point.x * scale;
      const z = point.z * scale;
      return new THREE.Vector3(x, terrainHeight(x, z) + 0.42, z);
    });
    const curve = new THREE.CatmullRomCurve3(routePoints);
    routeGroup.add(new THREE.Mesh(
      new THREE.TubeGeometry(curve, Math.max(12, routePoints.length * 2), 0.34, 5, false),
      routeMaterial,
    ));
  }
  if (routeGroup.children.length) {
    importedRouteMesh = routeGroup;
    scene.add(importedRouteMesh);
  } else {
    routeMaterial.dispose();
  }
}


function prepareRouteProgress(route: GPXRoute): void {
  const stride = Math.max(1, Math.ceil(route.points.length / 1600));
  const originalSegmentStarts = new Set(route.segmentStartIndices);
  const selectedIndices: number[] = [];
  for (let segmentIndex = 0; segmentIndex < route.segmentStartIndices.length; segmentIndex += 1) {
    const segmentStart = route.segmentStartIndices[segmentIndex];
    const segmentEnd = route.segmentStartIndices[segmentIndex + 1] ?? route.points.length;
    // A one-point fragment is not a traversable leg and must not become the finish.
    if (segmentEnd - segmentStart < 2) continue;
    for (let pointIndex = segmentStart; pointIndex < segmentEnd; pointIndex += 1) {
      if (pointIndex === segmentStart
        || pointIndex === segmentEnd - 1
        || pointIndex % stride === 0) {
        selectedIndices.push(pointIndex);
      }
    }
  }
  const selected = selectedIndices.map((index) => route.points[index]);
  const cosLat = Math.cos(routeCenterLat * Math.PI / 180);
  routeWorldPoints = selected.map((point) => new THREE.Vector3(
    (point.lon - routeCenterLon) * 111320 * cosLat * worldScale,
    0,
    -(point.lat - routeCenterLat) * 111320 * worldScale,
  ));
  routeWorldSegmentStarts = new Set<number>();
  routeWorldCumulative = [0];
  for (let i = 1; i < routeWorldPoints.length; i += 1) {
    if (originalSegmentStarts.has(selectedIndices[i])) {
      routeWorldSegmentStarts.add(i);
      routeWorldCumulative.push(routeWorldCumulative[i - 1]);
      continue;
    }
    const dx = routeWorldPoints[i].x - routeWorldPoints[i - 1].x;
    const dz = routeWorldPoints[i].z - routeWorldPoints[i - 1].z;
    routeWorldCumulative.push(routeWorldCumulative[i - 1] + Math.hypot(dx, dz));
  }
  routeProgressDistance = 0;
  routeProgressIndex = 0;
  routeCompleted = false;
  routeOffPath = false;
  routeStatusLabel.textContent = 'DI JALUR';
  routeProgressLabel.textContent = '0% · menunggu mulai';
}

function updateRouteProgress(): void {
  if (!importedRoute || routeWorldPoints.length < 2) {
    routeProgressLabel.textContent = 'BEBAS';
    routeStatusLabel.textContent = '';
    routeOffPath = false;
    return;
  }
  const route = importedRoute;
  const lastSegment = routeWorldPoints.length - 2;
  const start = Math.max(0, routeProgressIndex - 2);
  const end = Math.min(lastSegment, routeProgressIndex + 45);
  let bestDistanceSq = Infinity;
  let bestProgress = routeProgressDistance;
  let bestIndex = routeProgressIndex;
  const px = player.position.x;
  const pz = player.position.z;

  for (let i = start; i <= end; i += 1) {
    // Never project progress onto the artificial gap between GPX segments.
    if (routeWorldSegmentStarts.has(i + 1)) continue;
    const a = routeWorldPoints[i];
    const b = routeWorldPoints[i + 1];
    const dx = b.x - a.x;
    const dz = b.z - a.z;
    const lengthSq = dx * dx + dz * dz;
    const t = lengthSq > 0
      ? THREE.MathUtils.clamp(((px - a.x) * dx + (pz - a.z) * dz) / lengthSq, 0, 1)
      : 0;
    const nearestX = a.x + dx * t;
    const nearestZ = a.z + dz * t;
    const distanceSq = (px - nearestX) ** 2 + (pz - nearestZ) ** 2;
    if (distanceSq < bestDistanceSq) {
      bestDistanceSq = distanceSq;
      const segmentLength = Math.sqrt(lengthSq);
      bestProgress = routeWorldCumulative[i] + segmentLength * t;
      bestIndex = i;
    }
  }

  routeProgressDistance = Math.max(routeProgressDistance, bestProgress);
  routeProgressIndex = Math.max(routeProgressIndex, bestIndex);
  const totalWorldDistance = routeWorldCumulative[routeWorldCumulative.length - 1] || 1;
  const progress = THREE.MathUtils.clamp(routeProgressDistance / totalWorldDistance, 0, 1);
  const remainingKm = route.distanceKm * (1 - progress);
  const distanceToRouteMeters = Math.sqrt(bestDistanceSq) / totalWorldDistance * route.distanceKm * 1000;
  if (!routeOffPath && distanceToRouteMeters > 25) routeOffPath = true;
  else if (routeOffPath && distanceToRouteMeters < 18) routeOffPath = false;
  routeStatusLabel.textContent = routeOffPath
    ? `DI LUAR JALUR · ${Math.round(distanceToRouteMeters)} m`
    : 'DI JALUR';
  const endPoint = routeWorldPoints[routeWorldPoints.length - 1];
  const distanceToFinish = Math.hypot(px - endPoint.x, pz - endPoint.z);

  if (!routeCompleted && progress >= 0.98 && distanceToFinish <= 3.5) {
    routeCompleted = true;
    routeProgressDistance = totalWorldDistance;
  }
  routeProgressLabel.textContent = routeCompleted
    ? 'RUTE SELESAI'
    : `${Math.round(progress * 100)}% · ${remainingKm.toFixed(2)} km tersisa`;
  if (routeCompleted) routeStatusLabel.textContent = 'FINISH';
}

gpxInput.addEventListener('change', async () => {
  const file = gpxInput.files?.[0];
  if (!file) return;
  const loadGeneration = ++routeLoadGeneration;
  routeDemAbortController?.abort();
  const demController = new AbortController();
  routeDemAbortController = demController;
  imageryAbortController?.abort();
  const imageryController = new AbortController();
  imageryAbortController = imageryController;
  const currentImagerySearch = ++imagerySearchGeneration;
  gpxImagery.replaceChildren();
  if (file.size > 15 * 1024 * 1024) {
    gpxStatus.textContent = 'File terlalu besar. Batas ukuran 15 MB.';
    gpxInput.value = '';
    return;
  }
  try {
    const xmlText = await file.text();
    if (loadGeneration !== routeLoadGeneration) return;
    const route = parseGPX(xmlText);
    importedRoute = route;

    // Start imagery lookup immediately; DEM and OSM loading must not delay its UI.
    const imageryTitle = document.createElement('strong');
    imageryTitle.textContent = 'PENCARIAN IMAGERY';
    const imageryMessage = document.createElement('p');
    imageryMessage.textContent = 'Sedang mencari foto KartaView dan Mapillary di sepanjang rute…';
    gpxImagery.replaceChildren(imageryTitle, imageryMessage);
    const imageryPromise = fetchRouteImagery(route.points, route.segmentStartIndices, imageryController.signal);
    routeCenterLat = route.points.reduce((sum, point) => sum + point.lat, 0) / route.points.length;
    routeCenterLon = route.points.reduce((sum, point) => sum + point.lon, 0) / route.points.length;
    const cosLat = Math.cos(routeCenterLat * Math.PI / 180);
    const projected = route.points.map((point) => ({ x: (point.lon - routeCenterLon) * 111320 * cosLat, z: -(point.lat - routeCenterLat) * 111320 }));
    const extent = projected.reduce((maximum, point) => Math.max(maximum, Math.abs(point.x), Math.abs(point.z)), 1);
    worldScale = 105 / extent;
    OSM_CHUNK_SIZE = calculateOsmChunkSizeWorld(route.distanceKm, worldScale);
    const firstPoint = route.points[0];
    const startX = (firstPoint.lon - routeCenterLon) * 111320 * cosLat * worldScale;
    const startZ = -(firstPoint.lat - routeCenterLat) * 111320 * worldScale;
    // Clear the previous route's elevation before positioning this route.
    activeDemGrid = null;
    // Remove the previous route's DEM from the visible terrain immediately.
    updateTerrainGeometry();
    refreshGroundObjects();
    player.position.set(startX, terrainHeight(startX, startZ), startZ);
    clearOsmFeatures();
    clearMapillaryFeatureMarkers();
    prepareOsmRoutePrefetch(route);
    showGpxRoute(route);
    prepareRouteProgress(route);
    gpxStatus.textContent = `Rute dimuat: ${route.name} · mengambil elevasi DEM…`;
    try {
      const demGrid = await fetchDemGrid(routeCenterLat, routeCenterLon, worldScale, extent * 1.1, demController.signal);
      if (loadGeneration !== routeLoadGeneration) return;
      if (routeDemAbortController === demController) routeDemAbortController = null;
      activeDemGrid = demGrid;
      updateTerrainGeometry();
      refreshGroundObjects();
      showGpxRoute(route);
      gpxStatus.textContent = `Rute dimuat: ${route.name} · elevasi DEM aktif`;
      player.position.y = terrainHeight(player.position.x, player.position.z);
      try {
        updateOsmChunks(true);
        gpxStatus.textContent = `Rute dimuat: ${route.name} · DEM aktif · OSM dimuat bertahap`;
      } catch (osmError) {
        gpxStatus.textContent = `Rute dimuat: ${route.name} · DEM aktif · OSM tidak tersedia`;
      }
    } catch (demError) {
      if (loadGeneration !== routeLoadGeneration) return;
      if (routeDemAbortController === demController) routeDemAbortController = null;
      activeDemGrid = null;
      player.position.y = terrainHeight(player.position.x, player.position.z);
      updateTerrainGeometry();
      refreshGroundObjects();
      gpxStatus.textContent = `Rute dimuat: ${route.name} · DEM tidak tersedia, memakai terrain cadangan`;
      try {
        updateOsmChunks(true);
        gpxStatus.textContent = `Rute dimuat: ${route.name} · terrain cadangan · OSM dimuat bertahap`;
      } catch (osmError) {
        gpxStatus.textContent = `Rute dimuat: ${route.name} · DEM dan OSM tidak tersedia`;
      }
    }
    gpxStats.innerHTML = `
      <div><b>${route.distanceKm.toFixed(2)} km</b><span>JARAK</span></div>
      <div><b>${Math.round(route.ascentM)} m</b><span>NAIK</span></div>
      <div><b>${Math.round(route.descentM)} m</b><span>TURUN</span></div>
    `;
    renderGpxProfile(route);
    void imageryPromise.then((imagery) => {
      if (currentImagerySearch !== imagerySearchGeneration) return;
      if (!imagery.configured) {
        gpxStatus.textContent += ' · Worker imagery belum terkonfigurasi';
        renderImageryPhotos([], []);
        return;
      }
      gpxStatus.textContent += ` · Foto: KartaView ${imagery.kartaviewPhotos}, Mapillary ${imagery.mapillaryImages} · objek geospasial Mapillary: ${imagery.mapillaryFeatures}`;
      renderImageryPhotos(imagery.photos, imagery.features);
      renderMapillaryFeatureMarkers(imagery.features);
      gpxImagery.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    }).catch(() => {
      if (currentImagerySearch !== imagerySearchGeneration) return;
      gpxStatus.textContent += ' · Pencarian imagery gagal';
      renderImageryPhotos([], []);
      const detail = document.createElement('p');
      detail.textContent = 'Tidak dapat menghubungi layanan imagery. Periksa koneksi Worker dan coba impor ulang GPX.';
      gpxImagery.append(detail);
    });
  } catch (error) {
    gpxStatus.textContent = error instanceof Error ? error.message : 'GPX gagal dibaca.';
    gpxStats.innerHTML = '';
    gpxProfile.innerHTML = '';
  }
});

function start(){active=true;paused=false;startScreen.classList.add('hidden');pauseLayer.classList.add('hidden');hud.classList.remove('hidden');pauseButton.classList.remove('hidden');if(innerWidth<800)touchControls.classList.remove('hidden');}
function pause(){if(!active)return;paused=true;pauseLayer.classList.remove('hidden');}
function resume(){paused=false;pauseLayer.classList.add('hidden');}
document.querySelector('#play')!.addEventListener('click',start);
document.querySelector('#resume')!.addEventListener('click',resume);
document.querySelector('#back-menu')!.addEventListener('click',()=>{active=false;paused=false;pauseLayer.classList.add('hidden');hud.classList.add('hidden');pauseButton.classList.add('hidden');touchControls.classList.add('hidden');startScreen.classList.remove('hidden');});
pauseButton.addEventListener('click',pause);
addEventListener('keydown',e=>{keys.add(e.key.toLowerCase());if(e.key==='Escape')paused?resume():pause();});
addEventListener('keyup',e=>keys.delete(e.key.toLowerCase()));

// Touch joystick
const stick=document.querySelector<HTMLDivElement>('#stick')!,knob=document.querySelector<HTMLDivElement>('#knob')!;
let pointer:number|null=null;
function updateStick(e:PointerEvent){const r=stick.getBoundingClientRect(),cx=r.left+r.width/2,cy=r.top+r.height/2;let dx=e.clientX-cx,dy=e.clientY-cy;const max=43,len=Math.hypot(dx,dy);if(len>max){dx=dx/len*max;dy=dy/len*max;}moveX=dx/max;moveY=dy/max;knob.style.transform=`translate(${dx}px,${dy}px)`;}
stick.addEventListener('pointerdown',e=>{pointer=e.pointerId;stick.setPointerCapture(pointer);updateStick(e);});
stick.addEventListener('pointermove',e=>{if(pointer===e.pointerId)updateStick(e);});
function resetStick(){pointer=null;moveX=moveY=0;knob.style.transform='translate(0,0)';}
stick.addEventListener('pointerup',resetStick);stick.addEventListener('pointercancel',resetStick);
// Sprint is integrated into the joystick: push it fully forward, like PUBG.


function animate(){
  requestAnimationFrame(animate);
  const dt=Math.min(clock.getDelta(),.04);
  if(active&&!paused){
    let inputX=moveX,inputY=moveY;
    if(keys.has('a')||keys.has('arrowleft'))inputX-=1;if(keys.has('d')||keys.has('arrowright'))inputX+=1;
    if(keys.has('w')||keys.has('arrowup'))inputY-=1;if(keys.has('s')||keys.has('arrowdown'))inputY+=1;
    const len=Math.hypot(inputX,inputY);if(len>1){inputX/=len;inputY/=len;}
    // Joystick directions are relative to the camera: up always means forward on screen.
    const x=inputX*Math.cos(cameraYaw)+inputY*Math.sin(cameraYaw);
    const z=-inputX*Math.sin(cameraYaw)+inputY*Math.cos(cameraYaw);
    const gear = gearStats();
    stamina = Math.min(stamina, gear.maxStamina);
    const joystickMagnitude = Math.hypot(moveX, moveY);
    const joystickSprint = pointer !== null && joystickMagnitude > 0.88 && moveY < -0.25;
    const sprintRequested = joystickSprint || keys.has('shift');
    const canSprint = sprintRequested && stamina > 1;
    const sprint = canSprint;
    const moving = len > .05;
    const terrainStep = 0.8;
    const gradientX = (terrainHeight(player.position.x + terrainStep, player.position.z)
      - terrainHeight(player.position.x - terrainStep, player.position.z)) / (2 * terrainStep);
    const gradientZ = (terrainHeight(player.position.x, player.position.z + terrainStep)
      - terrainHeight(player.position.x, player.position.z - terrainStep)) / (2 * terrainStep);
    const slopeAlongTravel = moving ? (gradientX * x + gradientZ * z) / len : 0;
    const uphill = slopeAlongTravel > 0.055;
    const downhill = slopeAlongTravel < -0.055;
    const terrainSpeedFactor = uphill ? 0.88 : downhill ? 1.035 : 1;
    const speed = (sprint ? 8.2 : 4.4) * gear.speed
      * (stamina < 12 ? .78 : 1) * terrainSpeedFactor;
    if (canSprint && moving) stamina = Math.max(0, stamina - gear.drain * dt);
    else stamina = Math.min(gear.maxStamina, stamina + gear.recovery * dt * (moving ? .55 : 1));
    const staminaPercent = stamina / gear.maxStamina * 100;
    staminaFill.style.width = `${staminaPercent.toFixed(0)}%`;
    staminaValue.textContent = `${Math.round(stamina)} / ${gear.maxStamina}`;
    updateEnvironment(dt);

    if(len>.05){
      player.position.x+=x*speed*dt;
      player.position.z+=z*speed*dt;
      player.rotation.y=Math.atan2(-x,-z);
      // Align the runner's body with the local terrain plane while preserving heading.
      const sideSlope = (-gradientX * z + gradientZ * x) / len;
      const targetGroundPitch = THREE.MathUtils.clamp(Math.atan(slopeAlongTravel), -0.28, 0.28);
      const targetGroundRoll = THREE.MathUtils.clamp(Math.atan(sideSlope), -0.22, 0.22);
      const groundAlignAlpha = 1 - Math.exp(-5.5 * dt);
      player.rotation.x += (targetGroundPitch - player.rotation.x) * groundAlignAlpha;
      player.rotation.z += (targetGroundRoll - player.rotation.z) * groundAlignAlpha;
      const cadence = sprint ? (downhill ? 15.2 : uphill ? 13.4 : 14.2)
        : (downhill ? 9.2 : uphill ? 7 : 8);
      walkTime+=dt*cadence;
      // Sprint uses a quicker, more compact stride; uphill steps lift more at the knee.
      const stride = sprint ? (downhill ? .68 : uphill ? .52 : .62)
        : (downhill ? .52 : uphill ? .38 : .5);
      const gaitL=Math.sin(walkTime),gaitR=-gaitL;
      legL.rotation.x=gaitL*stride;
      legR.rotation.x=gaitR*stride;
      // Bend the knee mainly during swing; downhill running uses extra flex for a controlled landing.
      const kneeFlex=(swing:number)=>Math.max(0,swing)*(.48+(downhill?.2:0)+(uphill?.12:0)+(sprint?.16:0));
      kneeL.rotation.x=kneeFlex(gaitL);
      kneeR.rotation.x=kneeFlex(gaitR);
      // Counter-rotate the ankle against hip and knee motion so the shoe sole
      // stays aligned with the local ground plane instead of pitching with the shin.
      footL.rotation.x = -legL.rotation.x - kneeL.rotation.x;
      footR.rotation.x = -legR.rotation.x - kneeR.rotation.x;
      const armSwing = sprint ? .9 : .72;
      armL.rotation.x=-gaitL*stride*armSwing;
      armR.rotation.x=-gaitR*stride*armSwing;
      // A forward trunk lean and stronger arm drive distinguish sprinting from walking.
      const targetLean = sprint ? (uphill ? .25 : downhill ? .18 : .12)
        : uphill ? .2 : downhill ? .13 : 0;
      torso.rotation.x += (targetLean-torso.rotation.x)*(1-Math.exp(-7*dt));
      pack.rotation.x = torso.rotation.x;
      head.rotation.x = -torso.rotation.x*.45;
      // Re-center behind the travel direction automatically after a short manual-look window.
      if (Date.now() > cameraManualUntil) {
        const targetYaw = player.rotation.y;
        const yawDelta = Math.atan2(Math.sin(targetYaw-cameraYaw), Math.cos(targetYaw-cameraYaw));
        cameraYaw += yawDelta * (1 - Math.exp(-3.8*dt));
      }
    }
    player.position.x=THREE.MathUtils.clamp(player.position.x,-105,105);player.position.z=THREE.MathUtils.clamp(player.position.z,-105,105);
    updateOsmChunks();
    const groundY=terrainHeight(player.position.x,player.position.z);
    const movingNow=len>.05;
    // Keep the character root anchored to the sampled terrain. Vertical bounce here
    // lifts both feet at once and makes stance feet visibly float on uneven ground.
    // The articulated knees provide swing clearance without moving the whole character.
    player.position.y=groundY;
    if(!movingNow){
      player.rotation.x *= Math.exp(-5.5 * dt);
      player.rotation.z *= Math.exp(-5.5 * dt);
      torso.rotation.x*=Math.exp(-7*dt);
      pack.rotation.x=torso.rotation.x;
      head.rotation.x=-torso.rotation.x*.45;
      legL.rotation.x*=Math.exp(-8*dt);legR.rotation.x*=Math.exp(-8*dt);
      kneeL.rotation.x*=Math.exp(-8*dt);kneeR.rotation.x*=Math.exp(-8*dt);
      footL.rotation.x*=Math.exp(-8*dt);footR.rotation.x*=Math.exp(-8*dt);
      armL.rotation.x*=Math.exp(-8*dt);armR.rotation.x*=Math.exp(-8*dt);
    }
    // Keep each shoe from clipping through uneven terrain. This is a one-sided
    // contact constraint: it raises penetrating soles but never drags swing feet down.
    player.updateMatrixWorld(true);
    alignShoeToTerrain(footL, shoeL, legL, kneeL);
    alignShoeToTerrain(footR, shoeR, legR, kneeR);
    keepShoeAboveTerrain(footL, shoeL);
    keepShoeAboveTerrain(footR, shoeR);
    updateRouteProgress();
    cameraTarget.set(player.position.x,player.position.y+1.35,player.position.z);
    const horizontalDistance = Math.cos(cameraPitch) * cameraDistance;
    cameraDesired.set(player.position.x + Math.sin(cameraYaw) * horizontalDistance, player.position.y + 1.35 + Math.sin(cameraPitch) * cameraDistance, player.position.z + Math.cos(cameraYaw) * horizontalDistance);
    camera.position.lerp(cameraDesired,1-Math.exp(-4*dt));camera.lookAt(cameraTarget);
    elevationLabel.textContent=activeDemGrid?`${Math.round(sampleDemElevation(activeDemGrid,player.position.x,player.position.z))} m`:`${Math.round(1240+player.position.y*18)} m`;
  }
  renderer.render(scene,camera);
}
camera.position.set(0,7,30);camera.lookAt(0,2,20);animate();
setTimeout(()=>loading.classList.add('hidden'),1550);
addEventListener('resize',()=>{camera.aspect=innerWidth/innerHeight;camera.updateProjectionMatrix();renderer.setSize(innerWidth,innerHeight);});
