import { pathPoint, vehicle } from './driving.js';

function setup(canvas) {
  const width = canvas.clientWidth;
  const height = canvas.clientHeight;
  const ratio = Math.min(devicePixelRatio, 2);
  if (!width || !height) return null;
  if (canvas.width !== Math.round(width * ratio) || canvas.height !== Math.round(height * ratio)) {
    canvas.width = Math.round(width * ratio);
    canvas.height = Math.round(height * ratio);
  }
  const context = canvas.getContext('2d');
  context.setTransform(canvas.width / width, 0, 0, canvas.height / height, 0, 0);
  context.clearRect(0, 0, width, height);
  return { context, width, height };
}

function fill(context, path, color) {
  context.fillStyle = color;
  context.fill(new Path2D(path));
}

function stroke(context, path, color, width) {
  context.strokeStyle = color;
  context.lineWidth = width;
  context.lineJoin = 'round';
  context.stroke(new Path2D(path));
}

function gradient(context, start, end, stops) {
  const paint = context.createLinearGradient(...start, ...end);
  stops.forEach(([offset, color]) => paint.addColorStop(offset, color));
  return paint;
}

function bolt(context, x, y, radius) {
  context.save();
  context.translate(x, y);
  context.scale(1, 1.2);
  context.beginPath();
  context.arc(0, 0, radius, 0, Math.PI * 2);
  context.fillStyle = '#101711';
  context.fill();
  context.strokeStyle = '#718078';
  context.lineWidth = 0.8;
  context.stroke();
  context.beginPath();
  context.moveTo(-radius * .38, radius * .36);
  context.lineTo(radius * .38, -radius * .36);
  context.stroke();
  context.restore();
}

function drawRearTrim(context) {
  const ledge = gradient(context, [0, 399], [0, 500], [[0, '#53615b'], [.21, '#313e3a'], [.44, '#212b28'], [1, '#0b1312']]);
  fill(context, 'M0 399 140 412 265 428 741 431 861 416 1000 393V500H0Z', ledge);
  fill(context, 'M0 430 146 439 282 460 740 460 864 440 1000 430V500H0Z', '#141f1c');
  stroke(context, 'M0 420 141 431 280 452 740 453 864 432 1000 420', '#54665d', 2);
  stroke(context, 'M0 430 146 439 282 460 740 460 864 440 1000 430', '#0b1410', 4);
  const panel = gradient(context, [0, 452], [0, 513], [[0, '#34443e'], [.45, '#202e29'], [1, '#101a17']]);
  fill(context, 'M290 474 334 458H669L713 474 687 500H315Z', panel);
  stroke(context, 'M290 474 334 458H669L713 474', '#56675e', 1.4);
  stroke(context, 'M316 486 344 470H659L688 486', '#121e19', 2);
  for (const x of [349, 650]) bolt(context, x, 480, 4);
  context.save();
  context.translate(500, 486);
  context.transform(1, 0, -.25, 1, 0, 0);
  context.fillStyle = '#8b9990';
  context.textAlign = 'center';
  context.font = '900 18px system-ui';
  context.fillText('RZR', 0, 0);
  context.restore();

  const seats = gradient(context, [0, 456], [0, 499], [[0, '#293731'], [.36, '#1b2823'], [1, '#0d1714']]);
  fill(context, 'M0 456 124 457 192 474 224 500H0Z', seats);
  fill(context, 'M1000 456 876 457 808 474 776 500H1000Z', seats);
  stroke(context, 'M0 456 124 457 192 474 224 500M1000 456 876 457 808 474 776 500', '#46564f', 2);
}

function drawFrontTrim(context, steering) {
  const dash = gradient(context, [0, 405], [0, 520], [[0, '#55635b'], [.24, '#293631'], [.58, '#1a2721'], [1, '#0d1513']]);
  fill(context, 'M0 415 144 407 243 419 366 424 476 399 675 399 779 415 1000 414V500H0Z', dash);
  stroke(context, 'M0 415 144 407 243 419 366 424 476 399 675 399 779 415 1000 414', '#63716a', 2);
  fill(context, 'M438 465 484 415 667 415 724 464 684 502H469Z', '#101a17');
  fill(context, 'M467 457 495 427H657L689 455 666 486H484Z', '#223e37');
  stroke(context, 'M487 445H664M499 470H650', '#618b7d', 1.1);
  context.fillStyle = '#a4cfba';
  context.font = '800 16px system-ui';
  context.textAlign = 'center';
  context.fillText('RZR', 575, 464);
  for (const x of [405, 753]) {
    fill(context, `M${x - 27} 449h54l-7 23h-40Z`, '#111c17');
    for (let y = 453; y <= 468; y += 5) stroke(context, `M${x - 19} ${y}H${x + 19}`, '#53645b', 1.1);
  }

  context.save();
  context.translate(278, 497);
  context.scale(1, .95);
  context.rotate(-steering * 1.65);
  const wheel = gradient(context, [-55, -69], [55, 65], [[0, '#647169'], [.18, '#303d36'], [.34, '#192621'], [1, '#111a16']]);
  context.beginPath();
  context.ellipse(0, 0, 80, 78, 0, 0, 2 * Math.PI);
  context.lineWidth = 21;
  context.strokeStyle = '#0a110f';
  context.stroke();
  context.lineWidth = 16;
  context.strokeStyle = wheel;
  context.stroke();
  fill(context, 'M-77 -21 -29 -13 -13 16 13 16 29 -13 77 -21 68 -4 30 8 14 73H-14L-30 8 -68 -4Z', '#15211b');
  fill(context, 'M-25 -11 -15 -21H15L25 -11 19 15 0 24 -19 15Z', '#3c4d43');
  stroke(context, 'M-55 -66 -42 -74M42 -74 55 -66', '#89988e', 1.2);
  context.restore();
}

export function drawCabin(canvas, reverseView, steering) {
  const surface = setup(canvas);
  if (!surface) return;
  const { context, width, height } = surface;
  context.scale(width / 1000, height / 500);

  const glass = gradient(context, [0, 25], [0, 440], [[0, '#142b282f'], [.24, '#d8f6ef13'], [.76, '#c4ded304'], [1, '#122b285e']]);
  fill(context, 'M143 42Q492 52 856 42L980 424 756 447 242 445 20 422Z', glass);
  const roof = gradient(context, [0, 0], [0, 66], [[0, '#161e1c'], [.52, '#34413e'], [.77, '#202e28'], [1, '#0d1713']]);
  fill(context, 'M0 0H1000V61L911 81 857 55 810 53 668 42 332 42 185 52 144 56 92 81 0 64Z', roof);
  fill(context, 'M110 0H887L842 25 714 31H283L154 25Z', '#26332e');
  stroke(context, 'M129 9H873L826 22 714 27H284L173 22Z', '#4e5f57', 1.25);
  stroke(context, 'M150 54 185 48 332 38H668L810 48 852 53', '#64756a', 1.4);
  stroke(context, 'M147 58 330 48H669L853 58', '#0d1713', 6);

  const pillar = gradient(context, [9, 120], [142, 173], [[0, '#161e1a'], [.4, '#34433b'], [.6, '#43544b'], [.76, '#26342e'], [1, '#121b17']]);
  fill(context, 'M117 0 160 25 164 49C146 92 120 147 104 201L51 424 18 447 0 412 0 351 56 167 96 62Z', pillar);
  stroke(context, 'M145 40 115 122 83 218 38 420', '#77867b', 2.3);
  stroke(context, 'M132 34 107 105 75 209 30 415', '#54665a', 4);
  stroke(context, 'M113 18 74 134 45 230 0 387', '#182720', 5);
  fill(context, 'M113 30 132 24 154 42 147 62 129 63 111 49Z', '#35463d');
  bolt(context, 132, 43, 4.1);
  bolt(context, 120, 52, 3.2);
  context.save();
  context.translate(1000, 0);
  context.scale(-1, 1);
  fill(context, 'M117 0 160 25 164 49C146 92 120 147 104 201L51 424 18 447 0 412 0 351 56 167 96 62Z', pillar);
  stroke(context, 'M145 40 115 122 83 218 38 420', '#738177', 2.3);
  stroke(context, 'M132 34 107 105 75 209 30 415', '#54665a', 4);
  stroke(context, 'M113 18 74 134 45 230 0 387', '#182720', 5);
  fill(context, 'M113 30 132 24 154 42 147 62 129 63 111 49Z', '#35463d');
  bolt(context, 132, 43, 4.1);
  context.restore();
  if (reverseView) {
    drawRearTrim(context);
  } else {
    fill(context, 'M502 39V57L476 60 474 78 484 86H570L577 79 573 61 545 57V39Z', '#182620');
    fill(context, 'M487 63H565L570 75 565 81H485L481 75Z', gradient(context, [0, 63], [0, 81],
      [[0, '#8aabb0'], [.55, '#506a69'], [.59, '#6b7d73'], [1, '#3b4d46']]));
    drawFrontTrim(context, steering);
  }
}

function drawCar(context, item, isPlayer) {
  context.save();
  context.translate(item.x, item.z);
  context.rotate(-item.yaw);
  const { width, length } = item;
  for (const side of [-1, 1]) {
    for (const end of [-1, 1]) {
      context.fillStyle = '#17211f';
      context.fillRect(side * width * .48 - .17, end * length * .32 - .29, .34, .58);
    }
  }
  context.beginPath();
  context.roundRect(-width / 2, -length / 2, width, length, .23);
  context.fillStyle = isPlayer ? '#dbf7eb' : '#748782';
  context.fill();
  context.lineWidth = isPlayer ? .105 : .07;
  context.strokeStyle = isPlayer ? '#163d31' : '#243a35';
  context.stroke();
  context.beginPath();
  context.roundRect(-width * .39, -length * .28, width * .78, length * .55, .16);
  context.fillStyle = isPlayer ? '#2f5b51' : '#354b47';
  context.fill();
  context.fillStyle = isPlayer ? '#84c2ad' : '#65827a';
  context.fillRect(-width * .34, length * .135, width * .68, length * .14);
  context.fillStyle = isPlayer ? '#8cf0c9' : '#acc5ac';
  for (const side of [-1, 1]) context.fillRect(side * width * .31 - .13, length * .395, .26, .14);
  if (isPlayer) {
    fill(context, `M0 ${length / 2 + .47} -.24 ${length / 2 + .14} .24 ${length / 2 + .14}Z`, '#b4f0d8');
  }
  context.restore();
}

export function drawMap(canvas, scenario, drive, reverseView, key) {
  const surface = setup(canvas);
  if (!surface) return;
  const { context, width, height } = surface;
  const { map, target, bounds } = scenario;
  const scale = Math.min((width - 12) / map.spanX, (height - 9) / map.spanZ);
  const anchorX = map.x + Math.sign(drive.x - map.x) * Math.max(0, Math.abs(drive.x - map.x) - width / scale * .37);
  const anchorZ = map.z + Math.sign(drive.z - map.z) * Math.max(0, Math.abs(drive.z - map.z) - height / scale * .37);
  context.translate(width / 2 - anchorX * scale, height / 2 - anchorZ * scale);
  context.scale(scale, scale);
  context.fillStyle = '#344540';
  context.fillRect(anchorX - width / scale / 2, anchorZ - height / scale / 2, width / scale, height / scale);
  context.fillStyle = '#283731';
  context.fillRect(bounds.left, -20, bounds.right - bounds.left, 20 + bounds.top);
  context.fillRect(bounds.left, bounds.bottom, bounds.right - bounds.left, 16);
  context.strokeStyle = '#628278';
  context.lineWidth = .10;

  if (key === 'bay') {
    for (let index = -5; index <= 5; index++) {
      if (index) context.strokeRect(index * 2.86 - 1.43, -7.25, 2.86, 5.35);
    }
    context.fillStyle = '#73857b';
    for (let x = -19; x < 20; x += 3.7) context.fillRect(x - .92, 3.66, 1.84, .08);
  } else {
    context.strokeStyle = '#8b9b8d';
    context.strokeRect(bounds.left, bounds.top, bounds.right - bounds.left, bounds.bottom - bounds.top);
    context.setLineDash([1.7, 1.7]);
    context.beginPath();
    context.moveTo(bounds.left, -4.1);
    context.lineTo(bounds.right, -4.1);
    context.stroke();
    context.setLineDash([]);
  }

  context.save();
  context.translate(target.x, target.z);
  context.rotate(-target.yaw);
  context.fillStyle = drive.complete ? '#4c957b' : '#396b5c';
  context.fillRect(-target.width / 2, -target.length / 2, target.width, target.length);
  context.strokeStyle = '#9ee4c8';
  context.lineWidth = .11;
  context.setLineDash([.31, .21]);
  context.strokeRect(-target.width / 2, -target.length / 2, target.width, target.length);
  context.restore();
  if (!drive.complete) {
    context.fillStyle = '#bbf2da';
    context.font = '800 1.13px Manrope, system-ui';
    context.textAlign = 'center';
    context.textBaseline = 'middle';
    context.fillText('P', target.x, target.z);
  }

  if (reverseView && !drive.complete) {
    context.strokeStyle = '#b8e7b6';
    context.lineWidth = .106;
    context.setLineDash([.17, .22]);
    context.beginPath();
    for (let index = 0; index < 16; index++) {
      const p = pathPoint(drive, -vehicle.length / 2 - .2 - index * .22);
      if (index === 0) context.moveTo(p.x, p.z);
      else context.lineTo(p.x, p.z);
    }
    context.stroke();
    context.setLineDash([]);
  }
  scenario.parked.forEach(item => drawCar(context, item, false));
  scenario.cones.forEach(item => fill(context,
    `M${item.x} ${item.z - .24}l-.22 .43h.44Z`, '#e69c63'));
  drawCar(context, { ...drive, ...vehicle }, true);
}
