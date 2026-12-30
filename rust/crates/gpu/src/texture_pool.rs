use crate::GpuContext;

/// Frames a texture nobody asked for is kept, for drawings that take turns (the
/// preview and a thumbnail).
const KEPT_FRAMES: u32 = 6;

struct Pooled {
    size: (u32, u32),
    texture: wgpu::Texture,
    last_used: u32,
}

/// Textures to draw into, used again and again. A phone has little graphics memory:
/// what a step no longer needs goes back at once with `release`, so a frame holds a
/// handful of textures however many layers and effects it has.
#[derive(Default)]
pub struct TexturePool {
    available: Vec<Pooled>,
    in_use: Vec<Pooled>,
    frame: u32,
}

impl TexturePool {
    /// Before a frame: everything is free again, and what has not been used lately goes.
    pub fn recycle_frame(&mut self) {
        self.available.append(&mut self.in_use);
        self.frame = self.frame.wrapping_add(1);
        let frame = self.frame;
        self.available
            .retain(|pooled| frame.wrapping_sub(pooled.last_used) <= KEPT_FRAMES);
    }

    pub fn acquire(
        &mut self,
        context: &GpuContext,
        width: u32,
        height: u32,
        label: &'static str,
    ) -> wgpu::Texture {
        let size = (width, height);
        let texture = match self
            .available
            .iter()
            .rposition(|pooled| pooled.size == size)
        {
            Some(index) => self.available.swap_remove(index).texture,
            None => context.create_render_texture(width, height, label),
        };
        self.in_use.push(Pooled {
            size,
            texture: texture.clone(),
            last_used: self.frame,
        });
        texture
    }

    /// Nothing drawn after this reads the texture. One that is not from here is left alone.
    pub fn release(&mut self, texture: &wgpu::Texture) {
        if let Some(index) = self
            .in_use
            .iter()
            .position(|pooled| pooled.texture == *texture)
        {
            self.available.push(self.in_use.swap_remove(index));
        }
    }
}
