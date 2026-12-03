.PHONY: all exif resize

ifndef VERBOSE
#.SILENT:
endif

INPUT := $(filter-out %_original,$(wildcard images/*))
OUTPUT := $(INPUT:images/%=docs/images/%)

all: exif resize

clean:
	rm -rf docs/images

exif:
	target/Image-ExifTool-13.64/exiftool -all= --ICC_Profile:all $(INPUT)

resize: $(OUTPUT)

docs/images/%.jpg: images/%.jpg
	echo $@
	mkdir -p "$$(dirname $@)"
	magick $< -colorspace RGB +sigmoidal-contrast 6.5,50% -filter Lanczos\
		-resize 1920x1080\>^\
		-sigmoidal-contrast 6.5,50% -colorspace sRGB -unsharp 1.5x1+0.7+0.02\
		-write $(@:.jpg=.avif) -write $(@:.jpg=.jxl) -write $(@:.jpg=.webp)\
		$@