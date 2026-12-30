struct VertexOutput {
    @builtin(position) position: vec4f,
    @location(0) tex_coord: vec2f,
}

struct EffectUniforms {
    resolution: vec2f,
    direction: vec2f,
    // sigma, step, radius
    scalars: vec4f,
}

@group(0) @binding(0) var input_texture: texture_2d<f32>;
@group(0) @binding(1) var input_sampler: sampler;
@group(1) @binding(0) var<uniform> uniforms: EffectUniforms;

fn weight_at(position: f32) -> f32 {
    let sigma = uniforms.scalars.x;
    return exp(-(position * position) / (2.0 * sigma * sigma));
}

// Two neighbours at a time: a look between them gives both in the right proportion.
@fragment
fn fragment_main(input: VertexOutput) -> @location(0) vec4f {
    let along = uniforms.direction * uniforms.scalars.y / uniforms.resolution;
    let radius = i32(uniforms.scalars.z);

    var color = textureSampleLevel(input_texture, input_sampler, input.tex_coord, 0.0);
    var total_weight = 1.0;

    for (var index = 1; index <= radius; index = index + 2) {
        let near = weight_at(f32(index) * uniforms.scalars.y);
        let far = weight_at(f32(index + 1) * uniforms.scalars.y);
        let weight = near + far;
        let offset = along * (f32(index) + far / weight);
        color = color + (textureSampleLevel(input_texture, input_sampler, input.tex_coord + offset, 0.0)
            + textureSampleLevel(input_texture, input_sampler, input.tex_coord - offset, 0.0)) * weight;
        total_weight = total_weight + 2.0 * weight;
    }

    return color / total_weight;
}
