import { Component, forwardRef, Suspense, useEffect, useImperativeHandle, useMemo, useRef, type ReactNode } from 'react'
import { Canvas, useFrame, useThree } from '@react-three/fiber'
import { OrbitControls, TransformControls } from '@react-three/drei'
import { ACESFilmicToneMapping, Euler, MOUSE, Object3D, PerspectiveCamera, Plane, Raycaster, Vector2, Vector3, type Group } from 'three'
import type { OrbitControls as OrbitControlsImpl } from 'three-stdlib'
import { Building, displayedWallHeight, Furnishing, RoomLights, type ViewMode } from './Building'
import { DEFAULT_APPEARANCE, planBounds, wallHeight, world } from '../domain/geometry'
import { EYE_HEIGHT, obstacles, spawnPoint } from './walk'
import type { Furniture, Point, Project } from '../domain/schema'

export interface ViewportHandle {
  screenshot: () => Promise<Blob>
  exportModel: () => Promise<ArrayBuffer>
  zoom: (factor: number) => void
  floorPoint: (x: number, y: number) => Point | null
}
interface Props {
  project: Project
  mode: ViewMode
  roomId?: string
  itemId?: string
  transform: 'move' | 'rotate'
  placing?: boolean
  reset: number
  speed: number
  onRoom?: (room: string, position: Point) => void
  onWall?: (id: string, room?: string) => void
  onItem?: (id: string) => void
  onTransform?: (item: Furniture) => void
  onExit?: () => void
  onNotice?: (message: string) => void
  clearSelection?: () => void
  requestExport: boolean
  onModelReady?: () => void
  readonly?: boolean
}

class CanvasError extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false }
  static getDerivedStateFromError() { return { failed: true } }
  render() {
    return this.state.failed ? <div className="viewport-fallback">The 3D viewport needs WebGL. Try a browser with hardware acceleration enabled.</div> : this.props.children
  }
}

function FurnitureControl({ item, transform, onChange }: { item: Furniture; transform: Props['transform']; onChange: (item: Furniture) => void }) {
  const tool = useMemo(() => new Object3D(), [])
  const model = useRef<Group>(null)
  useEffect(() => {
    tool.position.set(item.x, 0, item.z)
    tool.rotation.set(0, item.angle, 0)
    tool.updateMatrixWorld()
  }, [tool, item])
  const sync = () => {
    if (model.current) {
      model.current.position.set(tool.position.x - item.x, 0, tool.position.z - item.z)
      model.current.rotation.y = tool.rotation.y
    }
  }
  return <>
    <primitive object={tool} />
    <group position={[item.x, 0, item.z]} onClick={event => event.stopPropagation()}><group ref={model} rotation-y={item.angle}>
      <Furnishing item={{ ...item, x: 0, z: 0, angle: 0 }} />
    </group></group>
    <TransformControls object={tool} mode={transform === 'move' ? 'translate' : 'rotate'}
      showX={transform === 'move'} showY={transform === 'rotate'} showZ={transform === 'move'} size={.8}
      onObjectChange={sync} onMouseUp={() => {
        const angle = Math.atan2(Math.sin(tool.rotation.y), Math.cos(tool.rotation.y))
        if (Math.abs(tool.position.x - item.x) + Math.abs(tool.position.z - item.z) + Math.abs(angle - item.angle) > .0001) {
          onChange({ ...item, x: Math.max(-500, Math.min(500, tool.position.x)), z: Math.max(-500, Math.min(500, tool.position.z)), angle })
        }
        model.current?.position.set(0, 0, 0)
      }} />
  </>
}

function WalkCamera({ project, roomId, reset, speed, onExit, onNotice }: Pick<Props, 'project' | 'roomId' | 'reset' | 'speed' | 'onExit' | 'onNotice'>) {
  const { camera, gl } = useThree()
  const keys = useRef(new Set<string>())
  const look = useRef({ yaw: 0, pitch: 0, drag: false })
  const velocity = useRef(new Vector3())
  const desired = useMemo(() => new Vector3(), [])
  const rotation = useMemo(() => new Euler(0, 0, 0, 'YXZ'), [])
  const blocked = useMemo(() => obstacles(project), [
    project.plan.walls, project.plan.openings, project.plan.wallHeight, project.aspect,
    project.calibration.widthMetres, project.manualHeight, project.furniture,
  ])
  const handlers = useRef({ onExit, onNotice })
  handlers.current = { onExit, onNotice }

  useEffect(() => {
    const start = spawnPoint(project, blocked, roomId)
    if (!start) {
      handlers.current.onNotice?.('No clear walkthrough spawn was found. Check the room boundaries or move furniture.')
      handlers.current.onExit?.()
      return
    }
    camera.position.set(start[0], EYE_HEIGHT, start[1])
    look.current.yaw = Math.PI
    look.current.pitch = -.04
    camera.rotation.set(-.04, Math.PI, 0, 'YXZ')
    velocity.current.set(0, 0, 0)
  }, [blocked, camera, project.plan.rooms, roomId, reset])

  useEffect(() => {
    const surface = gl.domElement
    let hadLock = false
    const clear = () => { keys.current.clear(); look.current.drag = false }
    const down = (event: KeyboardEvent) => {
      if (event.key === 'Escape') { handlers.current.onExit?.(); return }
      if (event.target instanceof HTMLElement && event.target.closest('input,select,textarea,[contenteditable]')) return
      const key = event.key.toLowerCase()
      if ('wasd'.includes(key) && key.length === 1) { keys.current.add(key); event.preventDefault() }
    }
    const up = (event: KeyboardEvent) => keys.current.delete(event.key.toLowerCase())
    const click = () => {
      look.current.drag = true
      try { surface.requestPointerLock?.()?.catch(() => undefined) } catch { /* Drag remains available. */ }
    }
    const release = () => { look.current.drag = false }
    const move = (event: MouseEvent) => {
      if (document.pointerLockElement !== surface && !look.current.drag) return
      look.current.yaw -= event.movementX * .0024
      look.current.pitch = Math.max(-1.43, Math.min(1.43, look.current.pitch - event.movementY * .0024))
    }
    const lockChange = () => {
      if (document.pointerLockElement === surface) hadLock = true
      else if (hadLock) { clear(); handlers.current.onExit?.() }
    }
    surface.addEventListener('mousedown', click)
    window.addEventListener('mouseup', release)
    window.addEventListener('mousemove', move)
    window.addEventListener('keydown', down)
    window.addEventListener('keyup', up)
    window.addEventListener('blur', clear)
    document.addEventListener('pointerlockchange', lockChange)
    return () => {
      surface.removeEventListener('mousedown', click)
      window.removeEventListener('mouseup', release)
      window.removeEventListener('mousemove', move)
      window.removeEventListener('keydown', down)
      window.removeEventListener('keyup', up)
      window.removeEventListener('blur', clear)
      document.removeEventListener('pointerlockchange', lockChange)
      if (document.pointerLockElement === surface) document.exitPointerLock()
      clear()
    }
  }, [gl])

  useFrame((_, delta) => {
    const dt = Math.min(delta, .035), { yaw, pitch } = look.current
    rotation.set(pitch, yaw, 0)
    camera.quaternion.setFromEuler(rotation)
    desired.set(Number(keys.current.has('d')) - Number(keys.current.has('a')), 0, Number(keys.current.has('s')) - Number(keys.current.has('w')))
    if (desired.lengthSq()) desired.normalize().applyAxisAngle(UP, yaw).multiplyScalar(speed)
    velocity.current.lerp(desired, 1 - Math.exp(-14 * dt))
    const x = camera.position.x + velocity.current.x * dt, z = camera.position.z + velocity.current.z * dt
    if (!blocked([x, camera.position.z])) camera.position.x = x
    if (!blocked([camera.position.x, z])) camera.position.z = z
    camera.position.y = EYE_HEIGHT
  })
  return null
}
const UP = new Vector3(0, 1, 0)

function Scene(props: Props & { viewportRef: React.ForwardedRef<ViewportHandle> }) {
  const { project, mode, roomId, itemId, reset } = props
  const { camera, size, gl, scene, invalidate } = useThree()
  const orbit = useRef<OrbitControlsImpl>(null)
  const exportRoot = useRef<Group>(null)
  useEffect(() => {
    if (props.requestExport && exportRoot.current) props.onModelReady?.()
  }, [props.requestExport, props.onModelReady])
  const height = wallHeight(project).value
  const { width, span, center, framing } = useMemo(() => {
    const b = planBounds(project)
    const a = world(project, [b.minX, b.minZ]), c = world(project, [b.maxX, b.maxZ])
    const framing = project.plan.walls.flatMap(wall => {
      const top = displayedWallHeight(wall, height, b, mode)
      return [wall.a, wall.b].flatMap(pt => {
        const [x, z] = world(project, pt)
        return [new Vector3(x, -.15, z), new Vector3(x, top, z)]
      })
    })
    for (const x of [a[0], c[0]]) for (const z of [a[1], c[1]]) framing.push(new Vector3(x, -.15, z))
    return { width: Math.max(2, c[0] - a[0]), span: Math.max(2, c[1] - a[1]), center: new Vector3((a[0] + c[0]) / 2, 0, (a[1] + c[1]) / 2), framing }
  }, [project.plan.rooms, project.plan.walls, project.aspect, project.calibration.widthMetres, height, mode])
  const night = project.lighting.mode === 'Night'
  const brightness = project.lighting.brightness
  useEffect(() => {
    if (mode === 'Walkthrough') return
    const target = center.clone()
    const direction = (mode === 'Top' ? new Vector3(0, 1, .0001)
      : mode === 'Dollhouse' ? new Vector3(.87, 1.02, 1.24) : new Vector3(1.12, .83, 1.34)).normalize()
    const right = new Vector3().crossVectors(UP, direction).normalize()
    const up = new Vector3().crossVectors(direction, right)
    const relative = framing.map(point => point.clone().sub(center))
    const y = relative.map(point => point.dot(up))
    target.addScaledVector(up, (Math.min(...y) + Math.max(...y)) / 2)
    const tangent = Math.tan((camera instanceof PerspectiveCamera ? camera.fov : 37) * Math.PI / 360) * .84
    const aspect = size.width / Math.max(1, size.height)
    const distance = framing.reduce((max, point) => {
      const delta = point.clone().sub(target)
      return Math.max(max, delta.dot(direction) + Math.max(Math.abs(delta.dot(right)) / (tangent * Math.max(.1, aspect)), Math.abs(delta.dot(up)) / tangent))
    }, 3) + .9
    camera.position.copy(target).addScaledVector(direction, distance)
    camera.up.set(0, 1, 0)
    camera.lookAt(target)
    if (orbit.current) { orbit.current.target.copy(target); orbit.current.update() }
    if (camera instanceof PerspectiveCamera) {
      camera.far = Math.max(200, distance * 5)
      camera.updateProjectionMatrix()
    }
    invalidate()
  }, [camera, center, framing, reset, mode, size.width, size.height, invalidate])

  useImperativeHandle(props.viewportRef, () => ({
    floorPoint(x, y) {
      const rect = gl.domElement.getBoundingClientRect()
      const ray = new Raycaster()
      ray.setFromCamera(new Vector2((x - rect.left) / rect.width * 2 - 1, -(y - rect.top) / rect.height * 2 + 1), camera)
      const point = ray.ray.intersectPlane(new Plane(UP, 0), new Vector3())
      return point ? [point.x, point.z] : null
    },
    zoom(factor) {
      if (!orbit.current) return
      camera.position.sub(orbit.current.target).multiplyScalar(factor).add(orbit.current.target)
      orbit.current.update()
      invalidate()
    },
    screenshot() {
      gl.render(scene, camera)
      return new Promise((resolve, reject) => gl.domElement.toBlob(blob => blob ? resolve(blob) : reject(new Error('Could not capture the viewport.')), 'image/png'))
    },
    async exportModel() {
      const root = exportRoot.current
      if (!root) throw new Error('The model export scene is unavailable.')
      const { GLTFExporter } = await import('three/addons/exporters/GLTFExporter.js')
      const result = await new GLTFExporter().parseAsync(root, { binary: true })
      if (!(result instanceof ArrayBuffer)) throw new Error('Could not create a GLB model.')
      return result
    },
  }), [camera, gl, invalidate, scene])

  const extent = Math.max(width, span)
  const ground = night ? '#252d2a' : '#eeefe8'
  const ambient = ((project.appearance[roomId ?? ''] ?? DEFAULT_APPEARANCE).light ? 1 : .93) * brightness
  return <>
    {!props.readonly && <color attach="background" args={[ground]} />}
    <hemisphereLight args={[night ? '#9aaed5' : '#fff9e5', night ? '#545253' : '#ada898', ambient * (night ? .32 : 1.95)]} />
    <directionalLight position={[center.x - extent * .65, extent * 1.4, center.z - extent * .43]}
      intensity={brightness * (night ? .18 : 2.25)} color={night ? '#a6b8ed' : '#fff1d5'}
      castShadow shadow-mapSize={[1536, 1536]} shadow-camera-left={-extent * 1.1} shadow-camera-right={extent * 1.1}
      shadow-camera-top={extent * 1.4} shadow-camera-bottom={-extent * 1.4} shadow-camera-far={extent * 5}
      shadow-normalBias={.028} shadow-bias={-.00008}>
      <object3D attach="target" position={[center.x, 0, center.z]} onUpdate={target => target.updateMatrixWorld()} />
    </directionalLight>
    <RoomLights project={project} roomId={roomId ?? ''} />
    <mesh rotation-x={-Math.PI / 2} position={[center.x, -.147, center.z]} receiveShadow>
      <planeGeometry args={[extent * 25, extent * 25]} />
      {props.readonly ? <shadowMaterial transparent opacity={.13} /> : <meshStandardMaterial color={ground} roughness={1} />}
    </mesh>
    {!props.readonly && mode !== 'Walkthrough' && <gridHelper position={[center.x, -.144, center.z]} args={[extent * 4, Math.max(16, Math.min(120, Math.round(extent * 4))), night ? '#535b50' : '#cdd1c4', night ? '#343d36' : '#dce0d5']} />}
    <Building project={project} mode={mode} selectedRoom={props.readonly ? undefined : roomId}
      onRoom={mode === 'Walkthrough' || props.readonly ? undefined : props.onRoom}
      onWall={mode === 'Walkthrough' || props.placing || props.readonly ? undefined : props.onWall}
      furnitureSlot={item => item.id === itemId && !props.placing && mode !== 'Walkthrough' && props.onTransform
        ? <FurnitureControl key={item.id} item={item} transform={props.transform} onChange={props.onTransform} />
        : <Furnishing key={item.id} item={item} onClick={mode === 'Walkthrough' || props.placing || props.readonly ? undefined : event => {
          event.stopPropagation(); props.onItem?.(item.id)
        }} />} />
    {mode === 'Walkthrough' ? <WalkCamera {...props} /> :
      <OrbitControls ref={orbit} makeDefault enableRotate={mode !== 'Top'} enableDamping
        mouseButtons={{ LEFT: mode === 'Top' ? MOUSE.PAN : MOUSE.ROTATE, MIDDLE: MOUSE.DOLLY, RIGHT: MOUSE.PAN }}
        minDistance={.5} maxDistance={extent * 16} maxPolarAngle={Math.PI / 2 - .025} />}
    {props.requestExport && <group visible={false}>
      <group ref={exportRoot} name={project.name}><Building project={project} mode="Orbit" /></group>
    </group>}
  </>
}

const Viewport = forwardRef<ViewportHandle, Props>(function Viewport(props, ref) {
  return <CanvasError>
    <Canvas shadows dpr={[1, 1.65]} frameloop={props.mode === 'Walkthrough' ? 'always' : 'demand'}
      camera={{ fov: 37, near: .04, far: 500, position: [8, 10, 12] }}
      gl={{ antialias: true, preserveDrawingBuffer: true, toneMapping: ACESFilmicToneMapping }}
      onPointerMissed={props.mode !== 'Walkthrough' ? props.clearSelection : undefined}
      fallback={<div className="viewport-fallback">WebGL is unavailable in this browser.</div>}>
      <Suspense fallback={null}><Scene {...props} viewportRef={ref} /></Suspense>
    </Canvas>
  </CanvasError>
})
export default Viewport
