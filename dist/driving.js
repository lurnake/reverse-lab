const radians = Math.PI / 180;
export const vehicle = { width: 1.72, length: 3.24, wheelbase: 2.2 };
const rearAxle = vehicle.wheelbase / 2;
const steeringLimit = 42 * radians;
const fullTurn = Math.PI * 2;

export const scenarios = {
  bay: {
    title: 'Reverse into the marked bay',
    instruction: 'Stop with all four wheels inside the lines.',
    approachLength: 23,
    setup: { x: 4.15, z: 0.55, yaw: Math.PI / 2 },
    target: { x: 0, z: -4.59, yaw: 0, width: 2.85, length: 5.35 },
    bounds: { left: -22, right: 22, top: -8.65, bottom: 10 },
    parked: [
      { x: -8.55, z: -4.56, yaw: 0, width: 1.85, length: 4.14, color: 0x567b81 },
      { x: -2.87, z: -4.7, yaw: Math.PI, width: 1.84, length: 4.28, color: 0x46525c },
      { x: 5.72, z: -4.58, yaw: Math.PI, width: 1.8, length: 4.16, color: 0x496e70 },
    ],
    cones: [{ x: -11.6, z: -1.4 }, { x: 10, z: -1.55 }, { x: 9.28, z: -1.55 }],
    map: { x: 0.6, z: -2.3, spanX: 20.2, spanZ: 11.1 },
  },
  street: {
    title: 'Parallel park along the curb',
    instruction: 'Reverse between the parked cars and stop inside the marked space.',
    approachLength: 24,
    setup: { x: 5.5, z: -1.25, yaw: Math.PI / 2 },
    target: { x: 0, z: 1.36, yaw: Math.PI / 2, width: 2.45, length: 6.42 },
    bounds: { left: -23, right: 23, top: -7.8, bottom: 2.77 },
    parked: [
      { x: -5.55, z: 1.45, yaw: Math.PI / 2, width: 1.87, length: 4.24, color: 0x933c32 },
      { x: 6.35, z: 1.45, yaw: Math.PI / 2, width: 1.82, length: 4.1, color: 0x41596a },
      { x: -13.0, z: 1.45, yaw: Math.PI / 2, width: 1.86, length: 4.3, color: 0x8c9890 },
    ],
    cones: [],
    map: { x: 0.25, z: -1.6, spanX: 20.8, spanZ: 10.8 },
  },
};

const approach = (value, target, amount) => {
  const difference = target - value;
  return value + Math.sign(difference) * Math.min(Math.abs(difference), amount);
};

function basis(yaw) {
  return [
    { x: Math.cos(yaw), z: -Math.sin(yaw) },
    { x: Math.sin(yaw), z: Math.cos(yaw) },
  ];
}

const dot = (a, b) => a.x * b.x + a.z * b.z;

function overlaps(a, b) {
  const aAxes = basis(a.yaw);
  const bAxes = basis(b.yaw);
  const delta = { x: b.x - a.x, z: b.z - a.z };
  const projection = (shape, axes, axis) =>
    (shape.width * Math.abs(dot(axes[0], axis)) + shape.length * Math.abs(dot(axes[1], axis))) / 2;

  return [...aAxes, ...bAxes].every(axis =>
    Math.abs(dot(delta, axis)) < projection(a, aAxes, axis) + projection(b, bAxes, axis));
}

function corners(pose) {
  const [side, forward] = basis(pose.yaw);
  return [-1, 1].flatMap(a => [-1, 1].map(b => ({
    x: pose.x + a * side.x * vehicle.width / 2 + b * forward.x * vehicle.length / 2,
    z: pose.z + a * side.z * vehicle.width / 2 + b * forward.z * vehicle.length / 2,
  })));
}

function collisionAt(pose, scenario) {
  const { left, right, top, bottom } = scenario.bounds;
  if (corners(pose).some(point => point.x < left || point.x > right || point.z < top || point.z > bottom)) {
    return scenario === scenarios.street && corners(pose).some(point => point.z > bottom)
      ? 'Mind the curb. Pull away to try again.'
      : 'You reached the edge. Pull away to try again.';
  }
  const shape = { ...pose, ...vehicle };
  if (scenario.parked.some(car => overlaps(shape, car))) return 'Contact with a parked car. Pull away to try again.';
  if (scenario.cones.some(cone => overlaps(shape, { ...cone, yaw: 0, width: 0.42, length: 0.42 }))) {
    return 'Contact with a cone. Pull away to try again.';
  }
  return '';
}

function inTarget(pose, target) {
  const angle = Math.atan2(Math.sin(pose.yaw - target.yaw), Math.cos(pose.yaw - target.yaw));
  if (Math.abs(angle) > 14 * radians) return false;
  const [side, forward] = basis(target.yaw);
  return corners(pose).every(point => {
    const offset = { x: point.x - target.x, z: point.z - target.z };
    return Math.abs(dot(side, offset)) < target.width / 2 - 0.07
      && Math.abs(dot(forward, offset)) < target.length / 2 - 0.07;
  });
}

export function newDrive(scenario) {
  return {
    x: scenario.setup.x - scenario.approachLength * Math.sin(scenario.setup.yaw),
    z: scenario.setup.z - scenario.approachLength * Math.cos(scenario.setup.yaw),
    yaw: scenario.setup.yaw, approaching: true, hasDrivenForward: false, speed: 0, steering: 0, gear: 'N', reverseDistance: 0,
    stoppedInTarget: 0, complete: false, collision: '', collisionFade: 0, blockedDirection: 0,
  };
}

export function advance(drive, scenario, inputs, dt) {
  if (drive.complete) return;
  const demand = Number(inputs.forward) - (drive.hasDrivenForward ? Number(inputs.reverse) : 0);
  const steer = Number(inputs.left) - Number(inputs.right);
  drive.steering = approach(drive.steering, steer * steeringLimit, dt * 4.4);
  drive.collisionFade = Math.max(0, drive.collisionFade - dt);
  if (demand === 0 || Math.sign(demand) !== drive.blockedDirection) drive.blockedDirection = 0;

  const braking = inputs.brake || demand * drive.speed < -0.04;
  const targetSpeed = braking ? 0 : demand > 0 ? 3.55 * demand : 2.52 * demand;
  const acceleration = braking ? 8.8 : demand ? 3.25 : 4.0;
  drive.speed = approach(drive.speed, targetSpeed, dt * acceleration);
  if (demand && !braking) drive.gear = demand > 0 ? 'D' : 'R';
  if (demand && Math.sign(demand) === drive.blockedDirection) drive.speed = 0;

  if (Math.abs(drive.speed) > 0.0001) {
    const distance = drive.speed * dt;
    const turn = distance * Math.tan(drive.steering) / vehicle.wheelbase;
    const middle = drive.yaw + turn / 2;
    const yaw = (drive.yaw + turn + fullTurn) % fullTurn;
    const next = {
      x: drive.x - rearAxle * Math.sin(drive.yaw) + distance * Math.sin(middle) + rearAxle * Math.sin(yaw),
      z: drive.z - rearAxle * Math.cos(drive.yaw) + distance * Math.cos(middle) + rearAxle * Math.cos(yaw),
      yaw,
    };
    const collision = collisionAt(next, scenario);
    if (collision) {
      drive.collision = collision;
      drive.collisionFade = 2.5;
      drive.blockedDirection = Math.sign(distance);
      drive.speed = 0;
    } else {
      Object.assign(drive, next);
      if (distance > 0) {
        drive.hasDrivenForward = true;
        if (drive.x >= scenario.setup.x - 0.8) drive.approaching = false;
      } else if (drive.x >= scenario.target.x - scenario.target.length / 2) {
        // Reversing beside the space starts the maneuver, even without pulling fully past it.
        drive.approaching = false;
      }
      if (!drive.approaching && distance < 0) drive.reverseDistance -= distance;
    }
  }

  const parked = drive.reverseDistance > 0.25 && Math.abs(drive.speed) < 0.025 && inTarget(drive, scenario.target);
  drive.stoppedInTarget = parked ? drive.stoppedInTarget + dt : 0;
  if (drive.stoppedInTarget >= 0.42) {
    drive.complete = true;
    drive.speed = 0;
    drive.collisionFade = 0;
  }
}

export function pathPoint(drive, distance) {
  const turn = distance * Math.tan(drive.steering) / vehicle.wheelbase;
  const middle = drive.yaw + turn / 2;
  const arc = Math.abs(turn) < 0.0001 ? distance : distance * Math.sin(turn / 2) / (turn / 2);
  return {
    x: drive.x - rearAxle * Math.sin(drive.yaw) + arc * Math.sin(middle),
    z: drive.z - rearAxle * Math.cos(drive.yaw) + arc * Math.cos(middle),
    yaw: drive.yaw + turn,
  };
}
