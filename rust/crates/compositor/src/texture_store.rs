use std::collections::HashMap;

use gpu::wgpu;

pub struct StoredTexture {
    texture: wgpu::Texture,
    version: u64,
}

impl StoredTexture {
    pub fn texture(&self) -> &wgpu::Texture {
        &self.texture
    }

    /// Changes with every new picture.
    pub fn version(&self) -> u64 {
        self.version
    }
}

#[derive(Default)]
pub struct TextureStore {
    textures: HashMap<String, StoredTexture>,
    pictures: u64,
}

impl TextureStore {
    pub fn upsert(&mut self, id: String, texture: wgpu::Texture) {
        self.pictures += 1;
        self.textures.insert(
            id,
            StoredTexture {
                texture,
                version: self.pictures,
            },
        );
    }

    /// The texture under this id, to be written over, when it has this size.
    pub fn rewrite(&mut self, id: &str, width: u32, height: u32) -> Option<wgpu::Texture> {
        let stored = self.textures.get_mut(id)?;
        if (stored.texture.width(), stored.texture.height()) != (width, height) {
            return None;
        }
        self.pictures += 1;
        stored.version = self.pictures;
        Some(stored.texture.clone())
    }

    pub fn get(&self, id: &str) -> Option<&StoredTexture> {
        self.textures.get(id)
    }

    pub fn remove(&mut self, id: &str) {
        self.textures.remove(id);
    }
}
