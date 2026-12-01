function getRandomInt(min, max) {
    min = Math.ceil(Math.min(min, max));
    max = Math.floor(Math.max(min, max));
    return Math.floor(Math.random() * (max - min + 1)) + min;
}

function getRandomFloat(min, max) {
    min = Math.min(min, max);
    max = Math.max(min, max);
    return Math.random() * (max - min) + min;
}

function lerp(init, end, t) {
    return init * (1 - t) + end * t;
}

function easeInOutCubic(x) {
    return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
}

class BackgroundLayer {
    /** @type HTMLCanvasElement */ canvas;
    /** @type WebGLRenderingContext */ gl;

    vert = `
attribute vec4 aPos;
varying vec4 vertexColor;

void main() {
    gl_Position = aPos;
    vertexColor = vec4(aPos.x, aPos.y, 0.0, 1.0);
}`
    frag = `
// https://rhept.org/posts/scattering/
precision highp float;
varying vec4 vertexColor;
uniform vec2 resolution;
uniform float time;

#define camera_z 1.0

const float I0 = 11.0;
const vec3 sigma_r = vec3(0.33, 0.78, 1.89);
const float S_r = 0.17;
const float S_m = 0.05;
const float S_s = 0.07;
const float mie_w = 0.25;
const float sun_w = 0.0002;

vec3 sky_full(vec3 vd, vec3 sd) {
    float phase_r = 0.06 * (1.0 + dot(vd, sd) * dot(vd, sd));
    float phase_m = mie_w / (1.0 + mie_w + dot(vd, sd));
    phase_m = 0.3 * phase_m * phase_m;
    float phase_s = sun_w / (1.0 + sun_w + dot(vd, sd));
    phase_s = 4.0 * phase_s * phase_s;

    vec3 sigma_sum = S_r * sigma_r + S_m;
    vec3 phase_sum = S_r * sigma_r * phase_r + S_m * phase_m + S_s * phase_s;

    return I0 * sd.y / (sd.y + vd.y) * (phase_sum / sigma_sum) *
           (exp(sigma_sum / sd.y) - exp(-sigma_sum / vd.y));
}

void main() {
	vec2 uv = (2.*gl_FragCoord.xy - resolution.xy) / resolution.x;
    vec2 mouse_pos = 0.5 * vec2(1.5 * cos(time), 0.05 + 0.48 * (1.0 + sin(time)));

    vec3 view_dir = normalize(vec3(uv, camera_z));
    vec3 view_dir_reflected = vec3(view_dir.x, abs(view_dir.y), view_dir.z);
    vec3 sun_dir = -normalize(vec3(mouse_pos, camera_z));

    vec3 col = sky_full(view_dir_reflected, sun_dir);

    if(view_dir.y < 0.0) {
        col = vec3(30.0 / 256.0);
    }
    col = pow(col, vec3(1.0 / 2.2)); // gamma correct

    gl_FragColor = vec4(col, 1.0);
}`

    constructor(/** @type HTMLCanvasElement */ canvas) {
        this.canvas = canvas;
        const gl = this.canvas.getContext("webgl", {
            alpha: false,
            depth: false,
            stencil: false,
            antialias: true,
            preserveDrawingBuffer: false,
        });
        if (gl) {
            this.gl = gl
        } else {
            throw "WebGL support unavaliable";
        }

        const vs = this.loadShader(gl.VERTEX_SHADER, this.vert);
        const fs = this.loadShader(gl.FRAGMENT_SHADER, this.frag);
        const program = gl.createProgram();
        gl.attachShader(program, vs);
        gl.attachShader(program, fs);
        gl.linkProgram(program);
        if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
            const log = gl.getProgramInfoLog(program);
            throw `Unable to initialize the shader program: ${log}`;
        }

        this.position_loc = gl.getAttribLocation(program, "aPos");
        this.position_buf = gl.createBuffer();
        gl.bindBuffer(gl.ARRAY_BUFFER, this.position_buf);
        const positions = [-1, -1, 3, -1, -1, 3];
        gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(positions), gl.STATIC_DRAW);

        this.resolution_loc = gl.getUniformLocation(program, "resolution");
        this.time_loc = gl.getUniformLocation(program, "time");

        this.program = program;
    }

    loadShader(type, source) {
        const gl = this.gl;

        const shader = gl.createShader(type);
        gl.shaderSource(shader, source);
        gl.compileShader(shader);

        if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
            const log = gl.getShaderInfoLog(shader);
            gl.deleteShader(shader);
            throw `An error occurred compiling the shaders: ${log}`;
        }
        return shader;
    }

    frame({ time, size }) {
        const gl = this.gl;

        gl.clear(gl.COLOR_BUFFER_BIT);
        gl.useProgram(this.program);
        gl.enableVertexAttribArray(this.position_loc);
        gl.bindBuffer(gl.ARRAY_BUFFER, this.position_buf);
        gl.vertexAttribPointer(this.position_loc, 2, gl.FLOAT, false, 0, 0);
        gl.uniform2f(this.resolution_loc, size.canvas_width, size.canvas_height);
        gl.uniform1f(this.time_loc, time.elapsed / 10000);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
    }

    resize({ size }) {
        this.canvas.width = size.canvas_width;
        this.canvas.height = size.canvas_height;
        this.gl.viewport(0, 0, size.canvas_width, size.canvas_height);
    }
}

class BuildingLayer {
    /** @type HTMLCanvasElement */ canvas;
    /** @type CanvasRenderingContext2D */ctx;
    buildings = [];
    size = "";

    constructor(/** @type HTMLCanvasElement */ canvas) {
        this.canvas = canvas;
        let ctx = canvas.getContext("2d", {
            willReadFrequently: false,
            alpha: true,
        });
        if (ctx) {
            this.ctx = ctx;
        } else {
            throw "Canvas 2D unavaliable";
        }

        for (let i = 0; i < 15; i++) {
            let b = new Building();

            this.buildings.push({
                x: Math.random(),
                z: getRandomFloat(0, 40),
                building: b,
            });
        }

        this.buildings.sort((a, b) => b.z - a.z);
    }

    frame({ size, time }) {
        this.ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);

        for (const building of this.buildings) {
            const scale = (100 - building.z) / 100;
            const speed = 1 / 50 * scale;
            building.x -= speed * time.delta / 1000;

            building.building.draw(
                size,
                size.frame_width * building.x,
                size.frame_height * building.z / 100,
                scale,
                this.ctx,
            );
        }

        this.buildings = this.buildings.filter(building => {
            const x = building.x * size.frame_width;
            const min_x = -building.building.building_width * 1.5;
            return x > min_x;
        });

        while (this.buildings.length < 15) {
            let b = new Building();

            this.buildings.push({
                x: Math.random(),
                z: getRandomFloat(0, 40),
                building: b,
            });
        }

        this.buildings.sort((a, b) => b.z - a.z);

        this.ctx.lineWidth = 5;
        let left = size.frame_width / 3 * 1 * size.frame_scale;
        let right = size.frame_width / 3 * 2 * size.frame_scale;
        this.ctx.moveTo(left, 0);
        this.ctx.lineTo(left, size.canvas_height);
        this.ctx.moveTo(right, 0);
        this.ctx.lineTo(right, size.canvas_height);
        this.ctx.stroke();
    }

    resize({ size }) {
        this.canvas.width = size.canvas_width;
        this.canvas.height = size.canvas_height;
    }
}

// Based on rough.js, https://github.com/rough-stuff/rough, using MIT license.
// This is cut down significantly to only include the bits I need for this
// animation.  Some areas are modified to fit the look I want better (to do with
// length dependent scaling factors)
class RoughGen {
    defaultOptions = {
        maxRandomnessOffset: 2,
        lengthScale: 0.3,
        roughness: 1,
        bowing: 0.9,
        stroke: 'black',
    };

    rectangle(x, y, width, height, options) {
        const o = { ...this.defaultOptions, ...options };
        const paths = [];
        const outline = this.render_rectangle(x, y, width, height, o);
        if (o.fill) {
            const points = [[x, y], [x + width, y], [x + width, y + height], [x, y + height]];
            paths.push(this.solidFillPolygon(points, o));

        }
        if (o.stroke) {
            paths.push(outline);
        }
        return { shape: "rectangle", sets: paths, options: o };
    }

    render_rectangle(x, y, width, height, o) {
        const points = [
            [x, y],
            [x + width, y],
            [x + width, y + height],
            [x, y + height],
        ];
        return this.polygon(points, o);
    }

    polygon(points, o) {
        return this.linearPath(points, true, o);
    }

    linearPath(points, close, o) {
        const len = (points || []).length;
        if (len > 2) {
            const ops = [];
            for (let i = 0; i < (len - 1); i++) {
                ops.push(...this._doubleLine(points[i][0], points[i][1], points[i + 1][0], points[i + 1][1], o));
            }
            if (close) {
                ops.push(...this._doubleLine(points[len - 1][0], points[len - 1][1], points[0][0], points[0][1], o));
            }
            return { type: 'path', ops };
        } else if (len === 2) {
            return this.line(points[0][0], points[0][1], points[1][0], points[1][1], o);
        }
        return { type: 'path', ops: [] };
    }

    line(x1, y1, x2, y2, o) {
        return { type: 'path', ops: this._doubleLine(x1, y1, x2, y2, o) };
    }

    _doubleLine(x1, y1, x2, y2, o) {
        const o1 = this._line(x1, y1, x2, y2, o, false);
        const o2 = this._line(x1, y1, x2, y2, o, true);
        return o1.concat(o2);
    }

    _line(x1, y1, x2, y2, o, overlay) {
        const lengthSq = Math.pow((x1 - x2), 2) + Math.pow((y1 - y2), 2);
        const length = Math.sqrt(lengthSq) * o.lengthScale;
        let roughnessGain = 1;
        if (length < 200) {
            roughnessGain = 1;
        } else if (length > 500) {
            roughnessGain = 0.4;
        } else {
            roughnessGain = (-0.0016668) * length + 1.233334;
        }

        let offset = (o.maxRandomnessOffset / o.lengthScale) || 0;
        if ((offset * offset * 100) > lengthSq) {
            offset = length / 10;
        }

        const halfOffset = offset / 2;
        const divergePoint = 0.2 + this.random() * 0.2;
        let midDispX = o.bowing * (o.maxRandomnessOffset / o.lengthScale) * (y2 - y1) / 200;
        let midDispY = o.bowing * (o.maxRandomnessOffset / o.lengthScale) * (x1 - x2) / 200;
        midDispX = this._offsetOpt(midDispX, o, roughnessGain);
        midDispY = this._offsetOpt(midDispY, o, roughnessGain);
        const ops = [];
        const randomHalf = () => this._offsetOpt(halfOffset, o, roughnessGain);
        const randomFull = () => this._offsetOpt(offset, o, roughnessGain);
        const random = overlay ? randomHalf : randomFull;

        ops.push({
            op: 'move', data: [
                x1 + random(),
                y1 + random(),
            ],
        });
        ops.push({
            op: 'bcurveTo',
            data: [
                midDispX + x1 + (x2 - x1) * divergePoint + random(),
                midDispY + y1 + (y2 - y1) * divergePoint + random(),
                midDispX + x1 + 2 * (x2 - x1) * divergePoint + random(),
                midDispY + y1 + 2 * (y2 - y1) * divergePoint + random(),
                x2 + random(),
                y2 + random(),
            ],
        });

        return ops;
    }

    random() {
        return Math.random();
    }

    _offset(min, max, ops, roughnessGain = 1) {
        return ops.roughness * roughnessGain * ((this.random() * (max - min)) + min);
    }

    _offsetOpt(x, ops, roughnessGain = 1) {
        return this._offset(-x, x, ops, roughnessGain);
    }

    solidFillPolygon(points, o) {
        const len = points.length;

        if (len < 2) {
            return [];
        }

        const ops = [];
        const offset = (o.maxRandomnessOffset / o.lengthScale) || 0;

        ops.push({
            op: 'move', data: [
                points[0][0] + this._offsetOpt(offset, o),
                points[0][1] + this._offsetOpt(offset, o)
            ]
        });
        for (let i = 1; i < len; i++) {
            ops.push({
                op: 'lineTo', data: [
                    points[i][0] + this._offsetOpt(offset, o),
                    points[i][1] + this._offsetOpt(offset, o)]
            });
        }


        return { type: 'fillPath', ops };
    }

    toPaths(drawable) {
        const sets = drawable.sets || [];
        const o = drawable.options || this.defaultOptions;
        const paths = [];
        for (const drawing of sets) {
            let path = null;
            switch (drawing.type) {
                case 'path':
                    path = {
                        d: this.opsToPath(drawing),
                        stroke: o.stroke,
                    };
                    break;
                case 'fillPath':
                    path = {
                        d: this.opsToPath(drawing),
                        fill: o.fill,
                    };
                    break;
            }
            if (path) {
                paths.push(path);
            }
        }
        return paths;
    }

    opsToPath(drawing) {
        let path = '';
        for (const item of drawing.ops) {
            const data = item.data;
            switch (item.op) {
                case 'move':
                    path += `M${data[0]} ${data[1]} `;
                    break;
                case 'bcurveTo':
                    path += `C${data[0]} ${data[1]}, ${data[2]} ${data[3]}, ${data[4]} ${data[5]} `;
                    break;
                case 'lineTo':
                    path += `L${data[0]} ${data[1]} `;
                    break;
            }
        }
        return path.trim();
    }
}

class Building {
    static gen = new RoughGen();

    constructor() {
        const height = getRandomInt(2, 10);
        const widths = [2, 2, 2, 3, 3, 4];
        const width = widths[getRandomInt(0, widths.length - 1)];
        const floor_height = getRandomInt(70, 80);
        const column_width = getRandomInt(80, 110);

        const door_idx = getRandomInt(0, width - 1);
        const door_width = getRandomInt(14, 18);
        const door_height = getRandomInt(38, 42);

        const window_height = getRandomInt(16, 20);
        const window_width = getRandomInt(22, 28);

        this.building_height = height * floor_height;
        this.building_width = width * column_width;

        let rects = [{
            x: 0,
            y: 0,
            width: this.building_width,
            height: this.building_height,
        }];

        for (let i = 0; i < width; i++) {
            if (i == door_idx) {
                rects.push({
                    x: i * column_width + (column_width - door_width) / 2,
                    y: 0,
                    width: door_width,
                    height: door_height,
                })
            } else {
                rects.push({
                    x: i * column_width + (column_width - window_width) / 2,
                    y: door_height - window_height,
                    width: window_width,
                    height: window_height,
                })
            }
        }

        for (let y = 1; y < height; y++) {
            for (let x = 0; x < width; x++) {
                if (Math.random() > 0.98) {
                    continue;
                }
                rects.push({
                    x: x * column_width + (column_width - window_width) / 2,
                    y: y * floor_height + (door_height - window_height),
                    width: window_width,
                    height: window_height,
                })
            }
        }

        for (const rect of rects) {
            rect.fill = { r: Math.random() * 256, g: Math.random() * 256, b: Math.random() * 256 };
            rect.seed = Math.ceil(Math.random() * (2 ** 31));
            rect.roughness = getRandomFloat(0.5, 1.5);
            rect.grey = getRandomFloat(10, 50);
        }

        this.paths = [];
        for (const rect of rects) {
            const r = Building.gen.rectangle(
                rect.x,
                this.building_height - (rect.y + rect.height),
                rect.width,
                rect.height,
                { fill: { grey: rect.grey, ...rect.fill }, fillStyle: `solid`, seed: rect.seed, roughness: rect.roughness }
            );
            this.paths.push(Building.gen.toPaths(r));
        }
        this.paths = this.paths.flat();

        for (const path of this.paths) {
            path.d = new Path2D(path.d);
        }
    }

    draw(size, x, y, scale, ctx) {
        for (const rect of this.paths) {
            ctx.save();
            ctx.translate(x * size.frame_scale,
                size.vertical_offset + (size.frame_height - y - this.building_height * scale) * size.frame_scale);
            ctx.scale(size.frame_scale * scale, size.frame_scale * scale);

            if (!rect.fill) {
                ctx.lineWidth = 1 / (size.frame_scale * scale);
                ctx.strokeStyle = "black";
                ctx.stroke(rect.d);
            } else {
                let left = (size.frame_width - x) / size.frame_width;
                left = easeInOutCubic(left);

                let r = lerp(rect.fill.r, rect.fill.grey, left);
                let g = lerp(rect.fill.g, rect.fill.grey, left);
                let b = lerp(rect.fill.b, rect.fill.grey, left);

                ctx.fillStyle = `rgba(${r}, ${g}, ${b}, 1.0)`;
                ctx.fill(rect.d);
            }

            ctx.restore();
        }
    }
}

class Cityscape {
    layers = [
        new BackgroundLayer(document.getElementById("background")),
        new BuildingLayer(document.getElementById("buildings")),
    ];

    time = {
        start: performance.now(),
        elapsed: 0,
        delta: 0,
    };

    size = {
        // device pixel size of a canvas
        canvas_height: 0,
        canvas_width: 0,
        device_pixel_ratio: 0,

        // size of a drawing frame to base the animation around.  The frame will always
        // have a constant height and expand to consume all possible width.
        frame_min_width: 1920,
        frame_width: 0,
        frame_height: 1080,

        // The scale factor between the frame dimensions and the canvas pixel dimensions.
        frame_scale: 0,

        // offsets to position that rectangle.  There is no horizontal offset due
        // to the rectangle expanding to fit all horizontal space.
        vertical_offset: 0,
    };

    // Run a single frame's rendering for all layers
    frame() {
        let now = performance.now();
        let new_elapsed = now - this.time.start;
        this.time.delta = new_elapsed - this.time.elapsed;
        this.time.elapsed = new_elapsed;

        let data = { time: this.time, size: this.size };
        for (const layer of this.layers) {
            layer.frame(data)
        }
    }

    // Run resize logic for all layers
    // See link below for resize device pixel ratio logic:
    // https://stackoverflow.com/questions/74616600/html-canvas-coordinate-systems-and-rendering-process
    resize(/** @type ResizeObserverEntry */ entry) {
        let width;
        let height;
        const dPR = window.devicePixelRatio;
        if (entry.devicePixelContentBoxSize) {
            width = entry.devicePixelContentBoxSize[0].inlineSize;
            height = entry.devicePixelContentBoxSize[0].blockSize;
        } else if (entry.contentBoxSize) {
            if (entry.contentBoxSize[0]) {
                width = entry.contentBoxSize[0].inlineSize * dPR;
                height = entry.contentBoxSize[0].blockSize * dPR;
            } else {
                width = entry.contentBoxSize.inlineSize * dPR;
                height = entry.contentBoxSize.blockSize * dPR;
            }
        } else {
            width = entry.contentRect.width * dPR;
            height = entry.contentRect.height * dPR;
        }
        this.size.canvas_width = width;
        this.size.canvas_height = height;
        this.size.device_pixel_ratio = dPR;

        // try to use the full height, calculate the width that gives.
        this.size.frame_scale = this.size.canvas_height / this.size.frame_height;
        this.size.frame_width = this.size.frame_scale * this.size.canvas_width;
        this.size.vertical_offset = 0;

        // if that width is too low, calculate the reduced height and vertical offset.
        if (this.size.frame_width < this.size.frame_min_width) {
            this.size.frame_width = this.size.frame_min_width;
            this.size.frame_scale = this.size.canvas_width / this.size.frame_width;
            this.size.vertical_offset = (this.size.canvas_height - this.size.frame_height * this.size.frame_scale) / 2;
        }

        let data = { size: this.size };
        for (const layer of this.layers) {
            layer.resize(data)
        }
        this.frame();
    }

    // Start the animation loop
    run() {
        let observer = new ResizeObserver(([entry]) => {
            this.resize(entry);
        });
        observer.observe(document.querySelector("canvas"), { box: "device-pixel-content-box" });

        let callback = () => {
            this.frame();
            requestAnimationFrame(callback);
        };
        requestAnimationFrame(callback);
    }
}

const city = new Cityscape();
city.run();
