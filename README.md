# Seis6seis

Integración personalizada para Home Assistant con un conjunto de tarjetas para montar un panel de casa (con editor visual) y un tema oscuro.

![Vista previa](docs/preview.png)

## Contenido

| Carpeta | Descripción |
|---|---|
| `custom_components/seis6seis/` | Integración: registra las tarjetas en el frontend |
| `themes/seis6seis.yaml` | Tema oscuro (azul/ámbar) |

## Instalación

### HACS (repositorio personalizado)
1. HACS → menú ⋮ → *Repositorios personalizados*.
2. Añade la URL de este repositorio con categoría **Integración**.
3. Instala **Seis6seis** y reinicia Home Assistant.
4. *Ajustes → Dispositivos y servicios → Añadir integración → Seis6seis*.

### Manual
Copia `custom_components/seis6seis/` en `/config/custom_components/` y reinicia.

## Tarjetas

Tras añadir la integración, aparecen en el selector de tarjetas como **Seis6seis · …**, todas con editor visual:

| Tipo | Qué muestra |
|---|---|
| `custom:seis6seis-header` | Saludo, reloj e imagen según el momento del día |
| `custom:seis6seis-chips` | En casa, alarma, puertas y ventanas |
| `custom:seis6seis-indoor` | Temperatura, humedad y calidad del aire |
| `custom:seis6seis-lights` | Luces elegidas y en tu orden |
| `custom:seis6seis-climate` | Aires, calefacción y ventiladores |
| `custom:seis6seis-weather` | Tiempo actual y previsión |
| `custom:seis6seis-rooms` | Fichas de habitaciones con foto |
| `custom:seis6seis-water` | Litros por día |
| `custom:seis6seis-events` | Eventos del calendario |
| `custom:seis6seis-scenes` | Botones de escenas y scripts |
| `custom:seis6seis-status` | Avisos de la casa |
| `custom:seis6seis-room` | Todos los dispositivos de una estancia |

## Imágenes
Las tarjetas `header` y `rooms` usan imágenes tuyas. Por defecto se leen de `/config/www/img/` (`/local/img`, configurable con `image_path`):

- `header-casa-amanecer.jpg`, `header-casa-dia.jpg`, `header-casa-atardecer.jpg`, `header-casa-noche.jpg`
- `habitaciones/<nombre>.jpg` (por ejemplo `habitaciones/salon.jpg`)

## Tema
Copia `themes/seis6seis.yaml` a `/config/themes/` (con `frontend: themes: !include_dir_merge_named themes` en `configuration.yaml`), recarga los temas y selecciónalo en tu perfil.
