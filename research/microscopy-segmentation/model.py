"""Small two-level U-Net used for real CPU training."""
import torch
from torch import nn
from torch.nn import functional as F


def conv(in_ch, out_ch):
    return nn.Sequential(nn.Conv2d(in_ch,out_ch,3,padding=1,bias=False),nn.GroupNorm(4,out_ch),nn.SiLU(),
                         nn.Conv2d(out_ch,out_ch,3,padding=1,bias=False),nn.GroupNorm(4,out_ch),nn.SiLU())


class TinyUNet(nn.Module):
    def __init__(self):
        super().__init__()
        self.first = conv(1,8)
        self.second = conv(8,16)
        self.center = conv(16,24)
        self.up_second = conv(40,16)
        self.up_first = conv(24,8)
        self.output = nn.Conv2d(8,1,1)

    def forward(self, image):
        a=self.first(image)
        b=self.second(F.max_pool2d(a,2))
        c=self.center(F.max_pool2d(b,2))
        d=self.up_second(torch.cat((F.interpolate(c,scale_factor=2.,mode="nearest"),b),dim=1))
        e=self.up_first(torch.cat((F.interpolate(d,scale_factor=2.,mode="nearest"),a),dim=1))
        return self.output(e)


def tensor_image(images):
    return torch.from_numpy(images[:,None].copy()).float().div_(255)


def loss_function(logits, truth):
    prob=logits.sigmoid()
    overlap=(prob*truth).sum(dim=(2,3))
    union=prob.sum(dim=(2,3))+truth.sum(dim=(2,3))
    soft_dice=(2*overlap+1)/(union+1)
    return .55*F.binary_cross_entropy_with_logits(logits,truth)+.45*(1-soft_dice.mean())


def load_model(path):
    payload=torch.load(path,map_location="cpu",weights_only=True)
    model=TinyUNet().eval()
    model.load_state_dict(payload["weights"],strict=True)
    return model,float(payload["threshold"])


@torch.inference_mode()
def probabilities(model, images, batch_size=32):
    x=tensor_image(images)
    return torch.cat([model(chunk).sigmoid()[:,0] for chunk in x.split(batch_size)]).numpy()
