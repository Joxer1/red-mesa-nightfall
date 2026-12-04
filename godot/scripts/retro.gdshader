shader_type canvas_item;
uniform sampler2D screen_texture : hint_screen_texture, filter_nearest;
uniform float pixel_size = 2.0;
uniform float brightness = 1.0;
void fragment() {
 vec2 uv = (floor(SCREEN_UV / SCREEN_PIXEL_SIZE / pixel_size) + 0.5) * SCREEN_PIXEL_SIZE * pixel_size;
 vec3 col = texture(screen_texture, uv).rgb * brightness;
 float dither = mod(floor(FRAGCOORD.x / pixel_size) + floor(FRAGCOORD.y / pixel_size), 2.0) * 0.012;
 col = floor((col + dither) * 40.0) / 40.0;
 vec2 p = SCREEN_UV * 2.0 - 1.0;
 col *= 1.0 - 0.19 * dot(p, p);
 COLOR = vec4(col, 1.0);
}
