import Foundation
import CoreGraphics
import ImageIO
import UniformTypeIdentifiers

let context = CGContext(data: nil, width: 1024, height: 1024, bitsPerComponent: 8, bytesPerRow: 4096, space: CGColorSpaceCreateDeviceRGB(), bitmapInfo: CGImageAlphaInfo.noneSkipLast.rawValue)!
func color(_ r: CGFloat, _ g: CGFloat, _ b: CGFloat) -> CGColor { CGColor(red: r / 255, green: g / 255, blue: b / 255, alpha: 1) }
func ellipse(_ rect: CGRect, _ fill: CGColor) { context.setFillColor(fill); context.fillEllipse(in: rect) }
func polygon(_ points: [CGPoint], _ fill: CGColor) { context.setFillColor(fill); context.beginPath(); context.addLines(between: points); context.closePath(); context.fillPath() }
context.setFillColor(color(251, 245, 236)); context.fill(CGRect(x: 0, y: 0, width: 1024, height: 1024))
context.setFillColor(color(228, 202, 166)); context.addPath(CGPath(roundedRect: CGRect(x: 173, y: 130, width: 678, height: 565), cornerWidth: 58, cornerHeight: 58, transform: nil)); context.fillPath()
polygon([CGPoint(x: 120,y: 675), CGPoint(x: 512,y: 925), CGPoint(x: 904,y: 675)], color(130, 95, 72))
ellipse(CGRect(x: 284,y: 160,width: 456,height: 456), color(81, 61, 55))
polygon([CGPoint(x: 320,y: 450),CGPoint(x: 330,y: 650),CGPoint(x: 460,y: 540)],color(221, 161, 88))
polygon([CGPoint(x: 564,y: 540),CGPoint(x: 694,y: 650),CGPoint(x: 704,y: 450)],color(221, 161, 88))
ellipse(CGRect(x: 315,y: 245,width: 394,height: 320),color(221, 161, 88))
ellipse(CGRect(x: 418,y: 365,width: 25,height: 35),color(67, 53, 47)); ellipse(CGRect(x: 581,y: 365,width: 25,height: 35),color(67, 53, 47))
ellipse(CGRect(x: 440,y: 290,width: 145,height: 65),color(247, 222, 183))
polygon([CGPoint(x: 495,y: 341),CGPoint(x: 529,y: 341),CGPoint(x: 512,y: 324)],color(157, 88, 73))
context.setStrokeColor(color(181, 120, 67)); context.setLineWidth(17); context.setLineCap(.round)
for x in [475.0, 512.0, 549.0] { context.move(to: CGPoint(x:x,y:548));context.addLine(to:CGPoint(x:x,y:510));context.strokePath() }
let url = URL(fileURLWithPath: CommandLine.arguments[1])
let destination = CGImageDestinationCreateWithURL(url as CFURL, UTType.png.identifier as CFString, 1, nil)!
CGImageDestinationAddImage(destination, context.makeImage()!, nil); CGImageDestinationFinalize(destination)
