const IMAGE_HEADER = /^data:(image\/(?:jpeg|png));base64,/;
const PNG_SIGNATURE = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
const JPEG_SIGNATURE = Buffer.from([255, 216, 255]);

export function parseScreenshot(dataUrl) {
    if (typeof dataUrl !== "string") {
        return null;
    }

    const header = IMAGE_HEADER.exec(dataUrl);
    if (!header) {
        return null;
    }

    const data = dataUrl.slice(header[0].length);
    if (!data || data.length % 4 !== 0 || !/^[A-Za-z0-9+/]+={0,2}$/.test(data)) {
        return null;
    }

    const mediaType = header[1];
    const signature = mediaType === "image/jpeg" ? JPEG_SIGNATURE : PNG_SIGNATURE;
    const prefix = Buffer.from(data.slice(0, 12), "base64");
    if (!prefix.subarray(0, signature.length).equals(signature)) {
        return null;
    }

    return { mediaType, data, dataUrl };
}
